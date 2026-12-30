require "test_helper"

class Ideas::NeedsTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    @map.features.destroy_all
    @one = @map.variants.create!(name: "Projet 1")
    @two = @map.variants.create!(name: "Projet 2")
    @apple = plant_species(:apple)
  end

  def plant(variant: nil, species: @apple, **properties)
    @map.features.create!(layer: "plants", kind: "plant", variant:, geometry: { "type" => "Point", "coordinates" => [ 4.907, 50.341 ] }, properties: { "species_id" => species.id }.merge(properties.stringify_keys))
  end

  def needs(variant) = Ideas::Needs.new(@map, variant).as_json

  test "each idea buys its own plants and the common ones, not those in the ground" do
    plant
    plant(planted_on: "2024-11-20")
    2.times { plant(variant: @one) }
    plant(variant: @two)
    assert_equal 3, needs(@one)[:plants]
    assert_equal 2, needs(@two)[:plants]
  end

  test "a cost is what the palette knows, and says how many plants have no price" do
    @map.palette_items.create!(species: @apple, unit_price: 18.5)
    other = PlantSpecies.create!(latin_name: "Cornus controversa", plant_type: "tree")
    2.times { plant(variant: @one) }
    plant(variant: @one, species: other)
    assert_equal({ plants: 3, hedge_plants: 0, cost_cents: 3_700, without_price: 1 }, needs(@one))
    assert_equal({ plants: 0, hedge_plants: 0, cost_cents: 0, without_price: 0 }, needs(@two))
  end

  test "a planned hedge asks for its plants, whose species nobody knows yet" do
    line = { "type" => "LineString", "coordinates" => [ [ 4.907, 50.341 ], [ 4.908, 50.341 ] ] }
    @map.features.create!(layer: "structures", kind: "hedge", geometry: line, variant: @two, properties: { "planned" => true, "spacing_m" => 1, "rows" => 1 })
    @map.features.create!(layer: "structures", kind: "hedge", geometry: line, properties: { "spacing_m" => 1, "rows" => 1 })
    assert_in_delta 72, needs(@two)[:hedge_plants], 2
    assert_equal needs(@two)[:hedge_plants], needs(@two)[:without_price]
    assert_equal 0, needs(@one)[:hedge_plants]
  end
end

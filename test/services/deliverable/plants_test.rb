require "test_helper"
require_relative "../../test_helpers/collab_test_helper"

class Deliverable::PlantsTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    @owner = users(:michael)
    @map.features.where(layer: %w[plants existing]).delete_all
    @kept = @map.variants.create!(name: "Verger productif")
    @forest = @map.variants.create!(name: "Jardin-forêt")
  end

  def plant(species, lng:, number:, variant: nil, **properties)
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng:), variant:, created_by: @owner, updated_by: @owner,
                          properties: { "species_id" => plant_species(species).id, "number" => number }.merge(properties.stringify_keys))
  end

  def publish(variant_ids:)
    MapPublication.publish!(@map, by: @owner, kind: "deliverable",
      options: { "feature_layers" => MapFeature::LAYERS - %w[networks], "show_planned" => true, "variant_ids" => variant_ids })
  end

  test "groups the plan's plants: what is already there, then each variant's whole palette" do
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Le vieil aulne", geometry: point(lng: 4.9001),
                          properties: { "species" => "Alnus glutinosa", "number" => 7, "height_m" => 14 }, created_by: @owner, updated_by: @owner)
    plant(:apple, lng: 4.9002, number: 3, variety_id: plant_varieties(:reinette).id, planted_on: "2024-05-01")
    plant(:apple, lng: 4.9003, number: 12, variant: @kept)
    plant(:alder, lng: 4.9004, number: 20, variant: @forest)
    plant(:comfrey, lng: 4.9005, number: 30)

    data = Deliverable::Plants.new(publish(variant_ids: [ @forest.id, @kept.id ])).as_json
    groups = data[:groups].index_by { _1[:key] }
    assert_equal [ "existing", "variant-#{@forest.id}", "variant-#{@kept.id}" ], data[:groups].map { _1[:key] }
    assert_equal "Jardin-forêt", groups["variant-#{@forest.id}"][:name]

    existing = groups["existing"][:rows]
    assert_equal [ [ "7" ], [ "3" ] ], existing.map { _1[:numbers] }, "the tree already there and the apple already planted, tallest first"
    assert_equal plant_varieties(:reinette).id, existing.last[:varietyId]
    assert_equal [ 8, 9, 10 ], existing.last[:harvestMonths], "the species' harvest, the variety having no picking month"

    forest = groups["variant-#{@forest.id}"][:rows].map { _1[:numbers] }
    assert_equal [ [ "20" ], [ "30" ] ], forest, "its own alder and the common comfrey"
    assert_equal [ [ "12" ], [ "30" ] ], groups["variant-#{@kept.id}"][:rows].map { _1[:numbers] }

    assert_equal "Malus domestica", data[:species][plant_species(:apple).id.to_s][:latinName]
    assert_equal "Reinette grise", data[:varieties][plant_varieties(:reinette).id.to_s][:name]
  end

  test "one variant shown: one « Projet » group; no plants: nothing" do
    assert_nil Deliverable::Plants.new(publish(variant_ids: [])).as_json

    plant(:apple, lng: 4.9003, number: 12)
    data = Deliverable::Plants.new(publish(variant_ids: [])).as_json
    assert_equal [ "project" ], data[:groups].map { _1[:key] }
    assert_equal 1, data[:groups].first[:rows].first[:count]
  end
end

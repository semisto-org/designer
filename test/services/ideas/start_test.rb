require "test_helper"

class Ideas::StartTest < ActiveSupport::TestCase
  SHAPE = { "type" => "Polygon", "coordinates" => [ [ [ 4.907, 50.341 ], [ 4.9072, 50.341 ], [ 4.9072, 50.3412 ], [ 4.907, 50.341 ] ] ] }.freeze
  LINE = { "type" => "LineString", "coordinates" => [ [ 4.9072, 50.341 ], [ 4.9078, 50.341 ] ] }.freeze

  setup { @map = maps(:ahinvaux) }

  def draw(layer, kind, geometry, variant: nil, **properties)
    @map.features.create!(layer:, kind:, geometry:, variant:, properties: { "planned" => true }.merge(properties.stringify_keys))
  end

  def start(from: nil) = Ideas::Start.new(map: @map, by: users(:michael)).call(from:)

  test "on a plan without ideas, the plan takes a name and stays the one kept" do
    pond = draw("water", "pond", SHAPE)
    idea = start
    plan = @map.variants.ordered.first
    assert_equal [ I18n.t("variants.default_name", number: 1), I18n.t("relief_ideas.new_name") ], [ plan.name, idea.name ]
    assert plan.retained?
    assert_not idea.retained?
    # What was common stays common: nothing is copied before one idea changes it.
    assert_nil pond.reload.variant_id
    assert_empty idea.features
  end

  test "from an idea, its own elements are copied and the copies name each other" do
    plan = @map.variants.create!(name: "Projet 1")
    pond = draw("water", "pond", SHAPE, variant: plan)
    mound = draw("structures", "mound", SHAPE, variant: plan)
    pond.update!(properties: pond.properties.merge("topsoil_to" => [ { "to" => mound.id, "m3" => 4 } ], "subsoil_to" => mound.id))
    draw("water", "ditch", LINE, variant: plan, from_id: pond.id)
    before = plan.features.order(:id).map(&:as_geojson)

    idea = start(from: plan.id)
    twins = idea.features.index_by(&:kind)
    assert_equal %w[ditch mound pond], twins.keys.sort
    assert_equal twins["pond"].id, twins["ditch"].properties["from_id"]
    assert_equal [ { "to" => twins["mound"].id, "m3" => 4 } ], twins["pond"].properties["topsoil_to"]
    assert_equal twins["mound"].id, twins["pond"].properties["subsoil_to"]
    # The plan does not move.
    assert_equal before, plan.features.reload.order(:id).map(&:as_geojson)
  end

  test "a patch keeps what grows in it" do
    plan = @map.variants.create!(name: "Projet 1")
    patch = draw("plants", "patch", SHAPE, variant: plan)
    patch.patch_items.create!(species: plant_species(:apple), strata: "ground_cover", density: 4)
    copy = start(from: plan.id).features.sole
    assert_equal [ [ plant_species(:apple).id, 4 ] ], copy.patch_items.map { [ _1.species_id, _1.density.to_i ] }
  end

  test "each new idea has a name of its own, up to what a place can have" do
    first = start
    assert_equal "#{first.name} 2", start(from: first.id).name
    (MapVariant::MAX_PER_MAP - @map.variants.count).times { start }
    assert_raises(ActiveRecord::RecordInvalid) { start }
    assert_equal MapVariant::MAX_PER_MAP, @map.variants.count
  end
end

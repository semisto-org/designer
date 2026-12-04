require "test_helper"

# « Grimpe sur »: what a climber climbs on, checked on save, warned about
# when missing, and drawn up to its height in 3D.
class ClimbingSupportTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    @map.features.where(layer: %w[plants structures]).delete_all
    @kiwi = PlantSpecies.create!(genus: plant_species(:apple).genus, latin_name: "Actinidia arguta test", plant_type: "climber", strata: "vine", height_max_m: 8, spread_max_m: 3)
    @vine = plant!(@kiwi)
  end

  def plant!(species, lng: 4.906, lat: 50.341, **props)
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng:, lat:),
                          properties: { "species_id" => species.id }.merge(props.transform_keys(&:to_s)))
  end

  def support!(height: 2.4, type: "pergola")
    @map.features.create!(layer: "structures", kind: "climber_support",
                          geometry: { "type" => "LineString", "coordinates" => [ [ 4.90601, 50.341 ], [ 4.90605, 50.341 ] ] },
                          properties: { "support_type" => type, "height_m" => height })
  end

  test "a climber names an element of its map that can carry it" do
    pergola = support!
    @vine.update!(properties: @vine.properties.merge("climbs_on" => pergola.id.to_s))
    assert_equal pergola.id, @vine.reload.properties["climbs_on"]

    note = @map.features.create!(layer: "notes", kind: "note", geometry: point(lng: 4.906, lat: 50.341))
    @vine.properties = @vine.properties.merge("climbs_on" => note.id)
    assert_not @vine.valid?, "a note carries no climber"
    @vine.properties = @vine.properties.merge("climbs_on" => @vine.id)
    assert_not @vine.valid?, "not on itself"
    other = Map.create!(name: "Autre", owner: users(:bob), region: regions(:wallonia)).features.create!(layer: "structures", kind: "climber_support", geometry: point(lng: 4.906, lat: 50.341))
    @vine.properties = @vine.properties.merge("climbs_on" => other.id)
    assert_not @vine.valid?, "not on another map's element"
  end

  test "a support taken away leaves the climber editable" do
    pergola = support!
    @vine.update!(properties: @vine.properties.merge("climbs_on" => pergola.id))
    pergola.delete
    @vine.update!(properties: @vine.properties.merge("planted_on" => "2025-04-01"))
    assert_equal pergola.id, @vine.reload.properties["climbs_on"]
  end

  test "a climber without a support is warned about, until it climbs on one" do
    alert = @map.planting_alerts.alerts.find { _1.rule == "support" }
    assert alert, "the kiwi climbs on nothing"
    assert_equal @vine.id, alert.feature_id
    assert_includes alert.message, "Actinidia arguta test"

    @vine.update!(properties: @vine.properties.merge("climbs_on" => support!.id))
    assert_nil Map.find(@map.id).planting_alerts.alerts.find { _1.rule == "support" }
  end

  test "the 3D view grows a climber up its support, or a share of the tree it climbs" do
    pergola = support!(height: 2.4)
    @vine.update!(properties: @vine.properties.merge("climbs_on" => pergola.id))
    row = Relief::GrowingPlants.new(@map).as_json[:plants].find { _1[:id] == @vine.id }
    assert_equal 2.4, row[:climbsOnM]

    alder = plant!(plant_species(:alder), lng: 4.90602)
    @vine.update!(properties: @vine.properties.merge("climbs_on" => alder.id))
    rows = Relief::GrowingPlants.new(@map).as_json[:plants]
    climber = rows.find { _1[:id] == @vine.id }
    tree = rows.find { _1[:id] == alder.id }
    assert_in_delta tree[:heightM] * ClimbingSupport::TREE_SHARE, climber[:climbsOnM], 0.01
    assert_not tree.key?(:climbsOn), "no stray key on other plants"
  end
end

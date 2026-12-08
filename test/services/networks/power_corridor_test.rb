require "test_helper"

class Networks::PowerCorridorTest < ActiveSupport::TestCase
  M_LAT = 1 / 111_320.0

  setup do
    @map = maps(:ahinvaux)
    @today = Date.new(2026, 12, 8)
  end

  def line(height: 4, clearance: nil, buried: false)
    props = { "buried" => buried, "height_m" => height }
    props["clearance_m"] = clearance if clearance
    @map.features.create!(layer: "networks", kind: "electric_line", name: "Ligne ORES", properties: props,
                          geometry: { "type" => "LineString", "coordinates" => [ [ 4.905, 50.341 ], [ 4.907, 50.341 ] ] })
  end

  def apple(metres_north, planted_on: "2026-11-15")
    @map.features.create!(layer: "plants", kind: "plant", name: "Pommier",
                          geometry: point(lng: 4.906, lat: 50.341 + metres_north * M_LAT),
                          properties: { "species_id" => plant_species(:apple).id, "planted_on" => planted_on })
  end

  test "a tree in the strip that will grow past the line, with the year it does" do
    l = line(height: 4)
    tree = apple(2)
    apple(10) # outside the 3 m strip

    corridor = Networks::PowerCorridor.new(@map, today: @today)
    found = corridor.lines.sole
    assert_equal [ l.id, 4.0, 3.0 ], [ found.feature_id, found.height_m, found.clearance_m ]
    hit = found.trees.sole
    assert_equal tree.id, hit.feature_id
    assert_in_delta 2.0, hit.distance_m, 0.2
    assert hit.adult_height_m >= 4
    assert hit.reaches_on > @today
    assert_equal hit.reaches_on.year, corridor.tree_alerts[tree.id][:reachesOn].to_date.year
  end

  test "a wider strip, an existing tree already too tall, and a line too high to reach" do
    line(height: 4, clearance: 12)
    apple(10)
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Vieux chêne", properties: { "height_m" => 18 },
                          geometry: point(lng: 4.9062, lat: 50.341 - 5 * M_LAT))
    trees = Networks::PowerCorridor.new(@map, today: @today).lines.sole.trees
    assert_equal [ false, true ], trees.map(&:existing).sort_by { _1 ? 1 : 0 }

    @map.features.where(kind: "electric_line").update_all(properties: { "buried" => false, "height_m" => 20, "clearance_m" => 12 })
    assert_empty Networks::PowerCorridor.new(@map, today: @today).lines.sole.trees
  end

  test "a buried line or one without height has no corridor" do
    line(buried: true)
    @map.features.create!(layer: "networks", kind: "electric_line", properties: { "buried" => false },
                          geometry: { "type" => "LineString", "coordinates" => [ [ 4.905, 50.341 ], [ 4.907, 50.341 ] ] })
    assert_empty Networks::PowerCorridor.new(@map).lines
  end
end

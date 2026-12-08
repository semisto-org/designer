require "test_helper"

class Risks::AssessmentTest < ActiveSupport::TestCase
  M_LAT = 1 / 111_320.0
  M_LNG = 1 / (111_320.0 * Math.cos(50.341 * Math::PI / 180))

  setup do
    @map = maps(:ahinvaux)
    @today = Date.new(2026, 12, 8)
  end

  def square(lng, lat, metres)
    d_lng = metres * M_LNG
    d_lat = metres * M_LAT
    { "type" => "Polygon", "coordinates" => [ [ [ lng, lat ], [ lng + d_lng, lat ], [ lng + d_lng, lat + d_lat ], [ lng, lat + d_lat ], [ lng, lat ] ] ] }
  end

  def house = @map.features.create!(layer: "existing", kind: "building", name: "Maison", geometry: square(4.906, 50.341, 10))

  def assess(**) = Risks::Assessment.new(@map, today: @today, climate: false, observed: {}, **)

  def item(key, **) = assess(**).items.find { _1.key == key }

  test "a zone at fire risk with a house in its band" do
    house
    wood = @map.features.create!(layer: "existing", kind: "land_cover", name: "Pessière", geometry: square(4.906 + 15 * M_LNG, 50.341, 30),
                                 properties: { "cover" => "woodland", "fire_risk" => true, "fire_buffer_m" => 10 })
    found = item("fire:#{wood.id}")
    assert_equal [ "fire", "high" ], [ found.kind, found.severity ]
    assert_includes found.why, "Maison"
    assert_equal 2, found.point.size

    wood.update!(properties: wood.properties.merge("fire_buffer_m" => 2))
    assert_equal "watch", item("fire:#{wood.id}").severity
  end

  test "an old tree tall enough to reach the house, and a young walnut that will be" do
    building = house
    oak = @map.features.create!(layer: "existing", kind: "existing_tree", name: "Vieux chêne", properties: { "height_m" => 20 },
                                geometry: point(lng: 4.906 - 8 * M_LNG, lat: 50.341 + 5 * M_LAT))
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Petit sureau", properties: { "height_m" => 3 },
                          geometry: point(lng: 4.906 - 8 * M_LNG, lat: 50.341 + 6 * M_LAT))
    found = item("tree_fall:#{building.id}")
    assert_equal "high", found.severity
    assert_equal [ building.id, oak.id ], found.feature_ids
    assert_match(/Vieux chêne/, found.why)
  end

  test "a pond without a spillway, then with one" do
    pond = @map.features.create!(layer: "water", kind: "pond", name: "Mare", geometry: square(4.908, 50.341, 8))
    assert_equal "rain", item("rain:#{pond.id}").kind
    @map.features.create!(layer: "water", kind: "spillway", geometry: point(lng: 4.908, lat: 50.341 + 4 * M_LAT))
    assert_nil item("rain:#{pond.id}")
  end

  test "sectors of fire, frost and flood each say where to look" do
    %w[fire frost flood].each do |type|
      @map.features.create!(layer: "notes", kind: "sector", name: "Du nord", properties: { "sector_type" => type, "from_deg" => 0, "to_deg" => 40 },
                            geometry: { "type" => "LineString", "coordinates" => [ [ 4.906, 50.341 ], [ 4.907, 50.342 ] ] })
    end
    kinds = assess.items.select { _1.key.include?(":sector:") }.map(&:kind).sort
    assert_equal %w[fire frost rain], kinds
  end

  test "power lines only with the networks" do
    @map.features.create!(layer: "networks", kind: "electric_line", properties: { "buried" => false, "height_m" => 4 },
                          geometry: { "type" => "LineString", "coordinates" => [ [ 4.905, 50.341 ], [ 4.907, 50.341 ] ] })
    tree = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.906, lat: 50.341 + 2 * M_LAT),
                                 properties: { "species_id" => plant_species(:apple).id, "planted_on" => "2026-11-15" })
    assert_nil item("power_line:#{tree.id}")
    found = item("power_line:#{tree.id}", include_networks: true)
    assert_equal "watch", found.severity
    assert_match(/20\d\d/, found.why)
  end

  test "trees no hedge shelters from the spring cold wind" do
    @map.features.create!(layer: "notes", kind: "sector", name: "Bise", properties: { "sector_type" => "cold_wind", "from_deg" => 20, "to_deg" => 100 },
                          geometry: { "type" => "LineString", "coordinates" => [ [ 4.906, 50.341 ], [ 4.907, 50.342 ] ] })
    tree = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9065, lat: 50.3415),
                                 properties: { "species_id" => plant_species(:apple).id })
    found = item("wind:cold_wind")
    assert_includes found.feature_ids, tree.id
  end

  test "every item has its texts, and keys stay the same from one reading to the next" do
    house
    @map.features.create!(layer: "water", kind: "pond", geometry: square(4.908, 50.341, 8))
    first = assess
    assert first.items.all? { _1.title.present? && _1.why.present? && _1.todo.present? && !_1.title.include?("translation missing") }
    assert_equal first.keys, assess.keys
    assert first.as_json[:counts]["rain"].positive?
  end
end

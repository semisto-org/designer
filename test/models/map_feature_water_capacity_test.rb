require "test_helper"

class MapFeatureWaterCapacityTest < ActiveSupport::TestCase
  # ~20 m × 11 m at 50.3°.
  OUTLINE = { "type" => "Polygon", "coordinates" => [ [ [ 4.95, 50.3 ], [ 4.95028, 50.3 ], [ 4.95028, 50.3001 ], [ 4.95, 50.3001 ], [ 4.95, 50.3 ] ] ] }.freeze

  setup { @map = maps(:ahinvaux) }

  test "a tank drawn as a point holds its capacity" do
    tank = @map.features.create!(layer: "water", kind: "water_tank", geometry: { "type" => "Point", "coordinates" => [ 4.95, 50.3 ] }, properties: { "capacity_l" => 3000 })
    assert_in_delta 3.0, tank.water_capacity_m3, 0.001
  end

  test "a masonry cistern drawn as an outline holds its area times its water depth" do
    pit = @map.features.create!(layer: "water", kind: "storage_pit", geometry: OUTLINE, properties: { "capacity_l" => 20_000, "depth_m" => 1.5, "pit_origin" => "masonry" })
    area = pit.measure_geometry["area"].to_f
    assert_in_delta area * 1.5, pit.water_capacity_m3, 0.01
  end
end

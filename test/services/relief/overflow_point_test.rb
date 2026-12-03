require "test_helper"
require "test_helpers/synthetic_terrain_helper"

class Relief::OverflowPointTest < ActiveSupport::TestCase
  include SyntheticTerrainHelper

  setup do
    @map = maps(:ahinvaux)
    centre = @map.boundary.centroid
    @cx, @cy = centre.x, centre.y
    # The ground falls towards the south (dy < 0): the pond's south edge is its low point.
    synthetic_terrain(@map) { |_dx, dy| 200 + dy * 0.1 }
    d = 0.0001
    @pond = @map.features.create!(layer: "water", kind: "pond",
      geometry: { "type" => "Polygon", "coordinates" => [ [ [ @cx - d, @cy - d ], [ @cx + d, @cy - d ], [ @cx + d, @cy + d ], [ @cx - d, @cy + d ], [ @cx - d, @cy - d ] ] ] })
  end

  test "a pond overflows at the lowest point of its outline" do
    found = Relief::OverflowPoint.new(@map, @pond).call
    assert_equal "low_point", found[:outlet]
    assert_in_delta @cy - 0.0001, found[:point][1], 0.00002
    assert_operator found[:rimHighM], :>, found[:groundM]
    assert_nil found[:spillway]
  end

  test "a spillway on the low side takes the water, one on the high side does not" do
    low = @map.features.create!(layer: "water", kind: "spillway", geometry: { "type" => "Point", "coordinates" => [ @cx, @cy - 0.0001 ] })
    found = Relief::OverflowPoint.new(@map, @pond).call
    assert_equal [ low.id, "spillway" ], [ found.dig(:spillway, :id), found[:outlet] ]

    low.update!(geometry: { "type" => "Point", "coordinates" => [ @cx, @cy + 0.0001 ] })
    found = Relief::OverflowPoint.new(@map, @pond).call
    assert_equal "low_point", found[:outlet]
    assert_operator found.dig(:spillway, :aboveLowM), :>, 1
  end

  test "nothing without a relief or for another element" do
    assert_nil Relief::OverflowPoint.new(maps(:ahinvaux).tap { _1.terrain.destroy! }.reload, @pond).call
    tank = @map.features.create!(layer: "water", kind: "water_tank", geometry: { "type" => "Point", "coordinates" => [ @cx, @cy ] })
    assert_nil Relief::OverflowPoint.new(@map, tank).call
  end
end

require "test_helper"
require "test_helpers/synthetic_terrain_helper"

class Relief::ContourTest < ActiveSupport::TestCase
  include SyntheticTerrainHelper

  setup do
    # About 71 m east–west and 111 m north–south.
    @map = Map.create!(name: "Coteau", owner: users(:michael), region: regions(:wallonia))
    @map.update!(boundary: square(lng: 4.9, lat: 50.34, size: 0.001))
    @centre = @map.boundary.centroid
  end

  test "on a slope rising to the north, the contour runs east–west across the whole terrain" do
    synthetic_terrain(@map) { |_dx, dy| 200 + dy * 0.1 }
    result = Relief::Contour.new(@map, lng: @centre.x, lat: @centre.y).call

    assert_equal "LineString", result.geometry["type"]
    assert_in_delta 200, result.elevation_m, 0.05
    refute result.closed
    lngs = result.geometry["coordinates"].map(&:first)
    assert_in_delta 4.9, lngs.min, 0.00002, "reaches the western edge of the boundary"
    assert_in_delta 4.901, lngs.max, 0.00002, "reaches the eastern edge"
    result.geometry["coordinates"].each { |_, lat| assert_in_delta @centre.y, lat, 0.000005 }
    assert_in_delta 71, result.length_m, 1.5
    assert_operator result.geometry["coordinates"].size, :<, 10, "a straight contour is simplified to a few points"
  end

  test "around a hill, the contour is a closed ring at the same distance from the top" do
    synthetic_terrain(@map) { |dx, dy| 210 - Math.hypot(dx, dy) * 0.2 }
    lat = @centre.y + 15 / 111_320.0
    result = Relief::Contour.new(@map, lng: @centre.x, lat:).call

    assert result.closed
    assert_in_delta 207, result.elevation_m, 0.1
    assert_in_delta 2 * Math::PI * 15, result.length_m, 3
    result.geometry["coordinates"].each do |lng, la|
      distance = Math.hypot((lng - @centre.x) * 111_320 * Math.cos(50.3405 * Math::PI / 180), (la - @centre.y) * 111_320)
      assert_in_delta 15, distance, 0.6
    end
  end

  test "noise in the heights does not make the line zigzag" do
    synthetic_terrain(@map) { |dx, dy| 200 + dy * 0.1 + ((dx.round + dy.round).even? ? 0.03 : -0.03) }
    result = Relief::Contour.new(@map, lng: @centre.x, lat: @centre.y).call
    result.geometry["coordinates"].each { |_, lat| assert_in_delta @centre.y, lat, 0.00001 }
  end

  # The IGN's altimetry API repeats each height over about 3 × 5 m, though it
  # is asked for every metre (Eric's map in the Vosges, feedback 28).
  test "a relief served in steps gives a smooth line that stays level" do
    slope = ->(dx, dy) { 200 + dy * 0.18 + 1.2 * Math.sin(dx / 12.0) }
    synthetic_terrain(@map) { |dx, dy| slope.call((dx / 3.25).floor * 3.25 + 1.6, (dy / 4.75).floor * 4.75 + 2.4).round(2) }
    result = Relief::Contour.new(@map, lng: @centre.x, lat: @centre.y).call

    heights = ->(geometry) { metres(geometry).map { |dx, dy| slope.call(dx, dy) } }
    assert_operator spread(heights.call(result.geometry)), :<, 0.25
    assert_operator spread(heights.call(result.computed)), :>, 0.4, "the line read before the smoothing climbs the steps"
    assert_operator sharpest_turn(result.geometry), :<, 25
    assert_operator sharpest_turn(result.computed), :>, 60

    # The middle of a step used to answer « flat ».
    6.times do |i|
      other = Relief::Contour.new(@map, lng: @centre.x + i * 0.000007, lat: @centre.y + i * 0.000005).call
      assert other.computed
      assert_operator spread(heights.call(other.geometry)), :<, 0.25
    end
  end

  test "the smoothing never takes the line off its level, even in a tight bend" do
    synthetic_terrain(@map) { |dx, dy| 210 - Math.hypot(dx, dy) * 0.4 }
    result = Relief::Contour.new(@map, lng: @centre.x, lat: @centre.y + 5 / 111_320.0).call
    assert result.closed
    metres(result.geometry).each { |dx, dy| assert_in_delta 208, 210 - Math.hypot(dx, dy) * 0.4, 0.12 }
  end

  test "explains why no line can be traced" do
    error = assert_raises(Relief::Contour::Error) { Relief::Contour.new(@map, lng: @centre.x, lat: @centre.y).call }
    assert_equal :no_relief, error.key
    assert_match(/Eau et relief/, error.message)

    synthetic_terrain(@map) { |_dx, _dy| 200 }
    assert_equal :flat, assert_raises(Relief::Contour::Error) { Relief::Contour.new(@map, lng: @centre.x, lat: @centre.y).call }.key
    assert_equal :outside_boundary, assert_raises(Relief::Contour::Error) { Relief::Contour.new(@map, lng: 4.95, lat: 50.34).call }.key
  end

  private
    # Metres east and north of the centre, as synthetic_terrain counts them.
    def metres(geometry)
      geometry["coordinates"].map do |lng, lat|
        [ (lng - @centre.x) * 111_320 * Math.cos(@centre.y * Math::PI / 180), (lat - @centre.y) * 111_320 ]
      end
    end

    def spread(values) = values.max - values.min

    # The sharpest change of direction between two segments, in degrees.
    def sharpest_turn(geometry)
      headings = metres(geometry).each_cons(2).map { |a, b| Math.atan2(b[1] - a[1], b[0] - a[0]) }
      headings.each_cons(2).map { |a, b| ((b - a + Math::PI) % (2 * Math::PI) - Math::PI).abs * 180 / Math::PI }.max
    end
end

require "test_helper"

class WaterLinks::RoofSizingTest < ActiveSupport::TestCase
  # A ~20 m × 11 m roof (1e-4° of latitude ≈ 11 m at 50.3°).
  ROOF = { "type" => "Polygon", "coordinates" => [ [ [ 4.95, 50.3 ], [ 4.95028, 50.3 ], [ 4.95028, 50.3001 ], [ 4.95, 50.3001 ], [ 4.95, 50.3 ] ] ] }.freeze

  setup do
    @map = maps(:ahinvaux)
    @map.update!(water_settings: { "annual_rainfall_mm" => 800 })
    @roof = @map.features.create!(layer: "existing", kind: "building", geometry: ROOF)
    @area = @roof.measure_geometry["area"].to_f
  end

  test "the diameter covers one square centimetre per square metre drained" do
    assert_equal 60, WaterLinks::RoofSizing.diameter_mm(20)
    assert_equal 80, WaterLinks::RoofSizing.diameter_mm(48)
    assert_equal 120, WaterLinks::RoofSizing.diameter_mm(100)
    assert_equal 150, WaterLinks::RoofSizing.diameter_mm(400)
  end

  test "a roof without tank gives its yearly yield and the tank range that suits it" do
    sizing = WaterLinks::RoofSizing.new(@map).for(@roof)
    annual = (@area * 0.9 * 800).round
    assert_equal annual, sizing[:annualLiters]
    assert_in_delta annual * 0.06, sizing[:tankLowL], 100
    assert_in_delta annual * 0.25, sizing[:tankHighL], 100
    assert_equal "none", sizing[:verdict]
    assert_equal false, sizing[:rainfallDefault]
    assert_equal (@area / 78.0).ceil, sizing[:advisedDownspouts]
    assert_empty sizing[:downspouts]
  end

  test "the tanks its downspouts fill are counted and judged" do
    spout = @map.features.create!(layer: "water", kind: "downspout", geometry: { "type" => "Point", "coordinates" => [ 4.95028, 50.3 ] })
    tank = @map.features.create!(layer: "water", kind: "water_tank", geometry: { "type" => "Point", "coordinates" => [ 4.9504, 50.3 ] }, properties: { "capacity_l" => 300 })
    @map.features.create!(layer: "water", kind: "overflow_pipe", properties: { "from_id" => spout.id, "to_id" => tank.id },
                          geometry: { "type" => "LineString", "coordinates" => [ [ 4.95028, 50.3 ], [ 4.9504, 50.3 ] ] })
    sizing = WaterLinks::RoofSizing.new(@map).for(@roof.reload)
    assert_equal [ tank.id ], sizing[:tanks].map { _1[:id] }
    assert_equal 300, sizing[:tankL]
    assert_equal "under", sizing[:verdict]
    assert_equal [ spout.id ], sizing[:downspouts].map { _1[:id] }
    assert_equal WaterLinks::RoofSizing.diameter_mm(sizing[:downspouts].first[:areaM2]), sizing[:downspouts].first[:diameterMm]

    tank.update!(properties: { "capacity_l" => 1_000_000 })
    assert_equal "over", WaterLinks::RoofSizing.new(@map).for(@roof)[:verdict]
  end

  test "the report of a roof carries its sizing" do
    assert WaterLinks::Report.applies?(@roof, @map)
    assert WaterLinks::Report.new(@map, @roof).as_json[:sizing]
  end
end

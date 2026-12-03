require "test_helper"

class WaterLinks::CollectionTest < ActiveSupport::TestCase
  # A ~20 m × 11 m roof (1e-4° of latitude ≈ 11 m at 50.3°).
  ROOF = { "type" => "Polygon", "coordinates" => [ [ [ 4.95, 50.3 ], [ 4.95028, 50.3 ], [ 4.95028, 50.3001 ], [ 4.95, 50.3001 ], [ 4.95, 50.3 ] ] ] }.freeze

  setup do
    @map = maps(:ahinvaux)
    @roof = @map.features.create!(layer: "existing", kind: "building", geometry: ROOF)
    @tank = @map.features.create!(layer: "water", kind: "water_tank", geometry: { "type" => "Point", "coordinates" => [ 4.9506, 50.3 ] })
  end

  def downspout(lng)
    @map.features.create!(layer: "water", kind: "downspout", geometry: { "type" => "Point", "coordinates" => [ lng, 50.3 ] })
  end

  def pipe(to)
    @map.features.create!(layer: "water", kind: "overflow_pipe",
                          geometry: { "type" => "LineString", "coordinates" => [ [ 4.9503, 50.29995 ], [ 4.9506, 50.3 ] ] },
                          properties: { "to_id" => to.id })
  end

  test "the runoff share follows the roof, the surface, or the element's own figure" do
    assert_equal 90, WaterLinks::Collection.runoff_pct("building", {})
    assert_equal 40, WaterLinks::Collection.runoff_pct("shed", { "roof" => "green" })
    assert_equal 50, WaterLinks::Collection.runoff_pct("terrace", { "surface" => "gravel" })
    assert_equal 30, WaterLinks::Collection.runoff_pct("zone", {})
    assert_equal 60.0, WaterLinks::Collection.runoff_pct("terrace", { "runoff_pct" => 60 })
  end

  test "two downspouts at both ends of a roof drain half of it each" do
    left = downspout(4.95)
    right = downspout(4.95028)
    roof_area = @roof.measure_geometry["area"].to_f
    collection = WaterLinks::Collection.new(@map)
    [ left, right ].each do |spout|
      found = collection.for(spout)
      assert_equal @roof.id, found[:roofId]
      assert_in_delta roof_area / 2, found[:areaM2], roof_area * 0.03
      assert_equal 90, found[:runoffPct]
    end
  end

  test "a tank knows the surface that fills it, a roof with downspouts sends nothing directly" do
    spout = downspout(4.95)
    link = @map.features.create!(layer: "water", kind: "overflow_pipe",
                                 geometry: { "type" => "LineString", "coordinates" => [ [ 4.95, 50.3 ], [ 4.9506, 50.3 ] ] })
    assert_equal spout.id, link.properties["from_id"]
    assert_equal @tank.id, link.properties["to_id"]
    fed = WaterLinks::Collection.new(@map).for(@tank)
    assert_in_delta @roof.measure_geometry["area"].to_f, fed[:fedAreaM2], 1
    assert_equal (fed[:fedAreaM2] * 0.9 * 10).round, fed[:litersPer10Mm]
  end

  test "a paved terrace linked to a tank collects nine tenths of its rain" do
    terrace = @map.features.create!(layer: "structures", kind: "terrace", geometry: { "type" => "Polygon", "coordinates" => [ [ [ 4.9503, 50.2999 ], [ 4.9504, 50.2999 ], [ 4.9504, 50.29995 ], [ 4.9503, 50.29995 ], [ 4.9503, 50.2999 ] ] ] },
                                       properties: { "surface" => "paved" })
    link = pipe(@tank)
    assert_equal terrace.id, link.properties["from_id"]
    found = WaterLinks::Collection.new(@map).for(terrace)
    assert_equal 90, found[:runoffPct]
    assert found[:areaM2].positive?
    assert WaterLinks::Report.new(@map, terrace).as_json[:collection]
  end
end

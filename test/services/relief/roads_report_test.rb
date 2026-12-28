require "test_helper"

class Relief::RoadsReportTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    @centre = @map.boundary.centroid
    @south = @map.boundary.envelope.exterior_ring.points.map(&:y).min
  end

  def way(id, tags, lat, from: -0.0005, to: 0.0005)
    { type: "way", id:, tags:, nodes: [ id * 10, id * 10 + 1 ],
      geometry: [ { lon: @centre.x + from, lat: }, { lon: @centre.x + to, lat: } ] }
  end

  test "the nearest first, one line per road, with where it runs from the place" do
    far = @south - 100 / 111_320.0
    stub_request(:get, %r{overpass}).to_return(status: 200, body: { elements: [
      way(1, { highway: "secondary", ref: "N937", maxspeed: "70" }, far, to: 0), way(2, { highway: "secondary", ref: "N937", surface: "asphalt" }, far, from: 0),
      way(3, { highway: "track" }, @centre.y, from: -0.05, to: 0.05)
    ] }.to_json)
    report = Relief::RoadsReport.new(@map).as_json
    assert report[:available]
    assert_match(/OpenStreetMap/, report[:attribution])
    track, main = report[:nearest]
    assert_equal "track", track[:kind]
    assert_operator track[:distance_m], :<=, 3, "it crosses the place"
    assert_equal 2, report[:nearest].size
    assert_equal [ "N937", 70, "asphalt", "S" ], main.values_at(:ref, :maxspeed_kmh, :surface, :direction)
    assert_in_delta 100, main[:distance_m], 6
  end

  test "OpenStreetMap down, or no outline" do
    stub_request(:get, %r{overpass}).to_return(status: 504)
    assert_equal({ available: false, reason: "unavailable" }, Relief::RoadsReport.new(@map).as_json)
  end
end

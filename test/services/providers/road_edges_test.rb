require "test_helper"
require_relative "../../support/map_data_test_helper"

class Providers::RoadEdgesTest < ActiveSupport::TestCase
  include MapDataTestHelper

  BOX = { south: 50.3398, west: 4.8995, north: 50.3403, east: 4.9005 }.freeze
  LAYER = "https://geoservices.wallonie.be/arcgis/rest/services/TOPOGRAPHIE/PICC_VDIFF/MapServer/20".freeze

  def edges = Providers::RoadEdges.new("url" => LAYER, "where" => "NATUR_CODE = 'VOB'", "attribution" => "SPW, PICC")

  def answer(*paths, more: false)
    { status: 200, body: { features: paths.map { |path| { geometry: { paths: [ path ] } } }, exceededTransferLimit: more }.to_json }
  end

  test "only where the region names a layer" do
    region = regions(:wallonia)
    region.update!(settings: region.settings.except("roads"))
    assert_nil Providers::RoadEdges.for(region)
    assert_nil Providers::RoadEdges.for(nil)
    region.update!(settings: region.settings.merge("roads" => { "edges" => { "url" => LAYER, "attribution" => "SPW, PICC" } }))
    assert_equal "SPW, PICC", Providers::RoadEdges.for(region).attribution
  end

  test "lines page after page, without their altitude, kept a month" do
    with_memory_cache do
      first = stub_request(:get, "#{LAYER}/query").with(query: hash_including("resultOffset" => "0", "where" => "NATUR_CODE = 'VOB'", "outSR" => "4326"))
        .to_return(answer([ [ 4.9, 50.34, 210.5 ], [ 4.9001, 50.34, 210.6 ] ], more: true))
      second = stub_request(:get, "#{LAYER}/query").with(query: hash_including("resultOffset" => "2000")).to_return(answer([ [ 4.9, 50.3401 ], [ 4.9001, 50.3401 ] ]))
      2.times { assert_equal [ [ [ 4.9, 50.34 ], [ 4.9001, 50.34 ] ], [ [ 4.9, 50.3401 ], [ 4.9001, 50.3401 ] ] ], edges.within(**BOX) }
      assert_requested first, times: 1
      assert_requested second, times: 1
    end
  end

  test "an ArcGIS error, sent with a 200, is not an empty place" do
    stub_request(:get, %r{PICC_VDIFF}).to_return(status: 200, body: { error: { message: "Service stopped" } }.to_json)
    assert_raises(Providers::RoadEdges::Unavailable) { edges.within(**BOX) }
    stub_request(:get, %r{PICC_VDIFF}).to_return(status: 500)
    assert_raises(Providers::RoadEdges::Unavailable) { edges.within(**BOX) }
  end
end

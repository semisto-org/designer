require "test_helper"
require_relative "../../support/map_data_test_helper"

class Providers::RoadsTest < ActiveSupport::TestCase
  include MapDataTestHelper

  BOX = { south: 50.3398, west: 4.8995, north: 50.3403, east: 4.9005 }.freeze

  def way(id, tags, nodes = [ 1, 2 ])
    { "type" => "way", "id" => id, "tags" => tags, "nodes" => nodes,
      "geometry" => nodes.each_index.map { |i| { "lon" => 4.9 + i * 0.0001, "lat" => 50.34 } } }
  end

  def stub_overpass(*ways)
    stub_request(:get, %r{overpass}).to_return(status: 200, body: { elements: ways }.to_json)
  end

  test "roads with their nodes, width, direction and surface" do
    stub = stub_request(:get, %r{overpass}).with(query: hash_including("data" => /way\["highway"\]\(50\.3398,4\.8995,50\.3403,4\.9005\)/))
      .to_return(status: 200, body: { elements: [
        way(1, { "highway" => "secondary", "name" => "Chaussée de Dinant", "ref" => "N937", "maxspeed" => "70", "lanes" => "2" }, [ 5, 6, 7 ]),
        way(2, { "highway" => "primary_link", "oneway" => "-1", "width" => "5,5 m", "surface" => "asphalt" }),
        way(3, { "highway" => "residential", "junction" => "roundabout", "maxspeed" => "20 mph", "bridge" => "yes", "tunnel" => "no" })
      ] }.to_json)
    main, link, round = Providers::Roads.build({}).within(**BOX)
    assert_requested stub
    assert_equal [ "w1", "secondary", "Chaussée de Dinant", "N937", 70, 2, 0 ], [ main.id, main.kind, main.name, main.ref, main.maxspeed, main.lanes, main.oneway ]
    assert_equal [ 5, 6, 7 ], main.nodes
    assert_equal [ 4.9001, 50.34 ], main.points.second
    assert_equal [ "primary", -1, 5.5, "asphalt" ], [ link.kind, link.oneway, link.width, link.surface ]
    assert_equal 1, round.oneway, "a roundabout turns one way"
    assert_nil round.maxspeed, "miles are not read as kilometres"
    assert round.bridge
    assert_not round.tunnel
  end

  test "squares, pavements and roads not built are left out" do
    stub_overpass(way(1, { "highway" => "pedestrian", "area" => "yes" }), way(2, { "highway" => "footway", "footway" => "sidewalk" }),
                  way(3, { "highway" => "proposed" }), way(4, { "highway" => "steps" }), way(5, { "highway" => "path" }, [ 1 ]))
    assert_empty Providers::Roads.build({}).within(**BOX)
  end

  test "busy, down, too large and switched off" do
    stub_request(:get, %r{overpass}).to_return(status: 429)
    assert_raises(Providers::Roads::Busy) { Providers::Roads.build({}).within(**BOX) }
    assert_raises(Providers::Roads::Unavailable) { Providers::Roads.build({}).within(south: 50.0, west: 4.0, north: 50.5, east: 4.5) }
    off = Providers::Roads.build("ROADS_PROVIDER" => "none")
    assert_not off.available?
    assert_raises(Providers::Roads::Unavailable) { off.within(**BOX) }
  end
end

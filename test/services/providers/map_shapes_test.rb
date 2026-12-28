require "test_helper"

class Providers::MapShapesTest < ActiveSupport::TestCase
  URL = "https://geoservices.wallonie.be/buildings/11".freeze
  # Clockwise, then a courtyard the other way round.
  OUTER = [ [ 0, 0 ], [ 0, 10 ], [ 10, 10 ], [ 10, 0 ], [ 0, 0 ] ].freeze
  COURTYARD = [ [ 4, 4 ], [ 6, 4 ], [ 6, 6 ], [ 4, 6 ], [ 4, 4 ] ].freeze
  APART = OUTER.map { |x, y| [ x + 20, y ] }.freeze

  def page(offset, features, more: false)
    stub_request(:get, "#{URL}/query").with(query: hash_including("resultOffset" => offset.to_s, "outSR" => "3812"))
      .to_return(body: { features:, exceededTransferLimit: more }.to_json, headers: { "Content-Type" => "application/json" })
  end

  def feature(id, rings) = { attributes: { OBJECTID: id, KIND: "BAT" }, geometry: { rings: } }

  test "reads every page and splits a multi-part building" do
    page(0, [ feature(1, [ OUTER, COURTYARD, APART ]) ], more: true)
    page(2000, [ feature(2, [ OUTER ]) ])
    found = Providers::MapShapes.new({ "url" => URL, "kind_field" => "KIND" }).within([ 0, 0, 50, 50 ], srid: 3812)
    assert_equal [ [ 1, 2 ], [ 1, 1 ], [ 2, 1 ] ], found.map { |footprint| [ footprint.id, footprint.rings.size ] }
    assert_equal "BAT", found.first.kind
  end

  test "reads lines with what the map says of them" do
    page(0, [ { attributes: { OBJECTID: 1, NAME: "Senne" }, geometry: { paths: [ [ [ 0, 0, 7 ], [ 5, 5, 6 ] ], [ [ 5, 5 ], [ 9, 9 ] ] ] } } ])
    found = Providers::MapShapes.new({ "url" => URL }).lines([ 0, 0, 50, 50 ], srid: 3812, fields: %w[NAME])
    assert_equal [ [ "Senne", [ [ 0, 0 ], [ 5, 5 ] ] ], [ "Senne", [ [ 5, 5 ], [ 9, 9 ] ] ] ], found.map { |attributes, points| [ attributes["NAME"], points ] }
  end

  test "an error said with a 200 is tried again, then raised" do
    stub = stub_request(:get, "#{URL}/query").with(query: hash_including({})).to_return(body: { error: { message: "busy" } }.to_json, headers: { "Content-Type" => "application/json" })
    assert_raises(Providers::MapShapes::Unavailable) do
      Providers::MapShapes.new({ "url" => URL }, sleeper: ->(_) { }).within([ 0, 0, 50, 50 ], srid: 3812)
    end
    assert_requested stub, times: 3
  end
end

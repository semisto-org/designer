require "test_helper"

class Providers::BuildingFootprintsTest < ActiveSupport::TestCase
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
    found = Providers::BuildingFootprints.new({ "url" => URL, "kind_field" => "KIND" }).within([ 0, 0, 50, 50 ], srid: 3812)
    assert_equal [ [ 1, 2 ], [ 1, 1 ], [ 2, 1 ] ], found.map { |footprint| [ footprint.id, footprint.rings.size ] }
    assert_equal "BAT", found.first.kind
  end

  test "an error said with a 200 is tried again, then raised" do
    stub = stub_request(:get, "#{URL}/query").with(query: hash_including({})).to_return(body: { error: { message: "busy" } }.to_json, headers: { "Content-Type" => "application/json" })
    assert_raises(Providers::BuildingFootprints::Unavailable) do
      Providers::BuildingFootprints.new({ "url" => URL }, sleeper: ->(_) { }).within([ 0, 0, 50, 50 ], srid: 3812)
    end
    assert_requested stub, times: 3
  end
end

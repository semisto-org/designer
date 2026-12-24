require "test_helper"

class Providers::RiverGaugesTest < ActiveSupport::TestCase
  URL = "https://hydrometrie.wallonie.be/services/KiWIS/KiWIS".freeze
  FROM = Time.iso8601("2021-07-15T06:00:00+02:00")

  setup { @gauges = Providers::RiverGauges.new({ "url" => URL, "rain" => "rain.1h", "flow" => "flow.1h" }, sleeper: ->(_) { }) }

  def answer(request, body) = stub_request(:get, URL).with(query: hash_including("request" => request)).to_return(body: body.to_json)

  test "one value an hour, nil where the gauge said nothing" do
    answer("getStationList", [ %w[station_no station_name station_latitude station_longitude CATCHMENT_SIZE river_name], [ "L1", "TUBIZE", "50.69", "4.2", "215,5", "Senne" ], [ "L2", "MUET", "50.7", "4.2", "", "" ] ])
    answer("getTimeseriesList", [ %w[station_no ts_id], %w[L1 12], %w[L2 13] ])
    answer("getTimeseriesValues", [ { ts_id: "12", data: [ [ "2021-07-15T06:00:00.000+02:00", 1.5 ], [ "2021-07-15T08:00:00.000+02:00", 3 ] ] }, { ts_id: "13", data: [ [ "2021-07-15T06:00:00.000+02:00", nil ] ] } ])
    found = @gauges.measured("flow", [ 4, 50, 5, 51 ], from: FROM, to: FROM + 2.hours)
    assert_equal [ "TUBIZE" ], found.map(&:name), "a gauge that said nothing is left out"
    assert_equal [ "Senne", 215.5, [ 1.5, nil, 3.0 ] ], [ found.first.river, found.first.catchment, found.first.series ]
  end

  test "no station there is not a failure" do
    answer("getStationList", { type: "error", code: "InvalidParameterValue", message: "No matches." })
    assert_empty @gauges.measured("rain", [ 4, 50, 5, 51 ], from: FROM, to: FROM + 2.hours)
  end

  test "a service that does not answer is tried again, then said unavailable" do
    stub = stub_request(:get, URL).with(query: hash_including({})).to_return(status: 503)
    assert_raises(Providers::RiverGauges::Unavailable) { @gauges.measured("rain", [ 4, 50, 5, 51 ], from: FROM, to: FROM + 2.hours) }
    assert_requested stub, times: 3
  end
end

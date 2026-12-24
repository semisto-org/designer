require "test_helper"
require "test_helpers/territories_test_helper"
require "test_helpers/flood_test_helper"

class Flood::BuildTest < ActiveSupport::TestCase
  setup do
    @territory = make_valley(make_team("Semisto", admin: users(:michael)))
    @storm = @territory.storms.create!(storm: "2021-07")
  end

  test "the rain runs down to the stream, and every drop is counted" do
    stub_storm
    Flood::Build.new(@storm).call
    @storm.reload
    assert_equal [ "ready", 4 ], [ @storm.status, @storm.metadata["hours"] ]
    balance = @storm.metadata["balance"]
    assert_operator balance["rain"], :>, 0
    assert_in_delta 0, balance["off"], (balance["rain"] + balance["inflow"]) / 1000

    place = @storm.metadata["place"]
    points = place["cols"] * place["rows"]
    dry, wet = %w[0 1].map { |hour| standing(@storm.sheet(hour), points) }
    assert_operator wet, :>, 0, "60 mm of rain gathers along the stream"
    assert_operator wet, :>=, dry
    assert_operator standing(@storm.sheet("top"), points), :>=, wet
    seen = JSON.parse(ActiveSupport::Gzip.decompress(@storm.sheet("seen")))
    assert_equal [ "MultiPolygon", 1 ], [ seen["type"], seen["coordinates"].size ]

    state = @storm.state
    assert_equal 4, state[:flooded_ha].size
    assert_operator state[:most], :>, 0
    assert_operator state[:check]["found_share"], :>, 0.1
    assert_equal 1.0, state[:surveyed_share]
  end

  test "what the gauges measured is kept nowhere (their licence)" do
    stub_storm
    Flood::Build.new(@storm).call
    assert_not_includes @storm.reload.metadata.to_json, FloodTestHelper::MEASURED.to_s
    assert_not_includes Flood::Status.new(@territory).as_json.to_json, FloodTestHelper::MEASURED.to_s
  end

  test "a drizzle floods nothing" do
    stub_storm(rain: [ 1, 1, 0, 0 ])
    stub_request(:get, FloodTestHelper::HYDRO).with(query: hash_including("request" => "getTimeseriesValues", "ts_id" => "12"))
      .to_return(body: [ { ts_id: "12", data: (-24..4).map { |h| [ (Time.iso8601(FloodTestHelper::FROM) + h.hours).iso8601, 1 ] } } ].to_json)
    Flood::Build.new(@storm).call
    assert_equal 0, @storm.reload.metadata["most"]
  end

  test "planted, the same rain leaves less water, in hedges and ponds that are counted" do
    stub_storm
    @territory.update!(boundary: commune_square(size: 0.004))
    Flood::Build.new(@storm).call
    planted = @territory.storms.create!(storm: "2021-07", scenario: "planted")
    Flood::Build.new(planted).call

    made = planted.reload.state[:works]
    assert_operator made["hedge_m"], :>, 100
    assert_operator made["ponds"], :>, 0
    assert_operator planted.metadata["balance"]["held"], :>, 0
    assert_operator planted.metadata["balance"]["out"], :<, @storm.reload.metadata["balance"]["out"]
    assert_operator planted.metadata["most"], :<=, @storm.metadata["most"]
    assert_nil planted.state[:check], "what was seen happened without the works"

    tile = planted.tile_index.keys.find { |key| key.start_with?("plants/") }
    count, = ActiveSupport::Gzip.decompress(planted.plants(tile.delete_prefix("plants/"))).unpack("V")
    assert_operator count, :>, 10

    state = Flood::Status.new(@territory.reload).of("2021-07")
    assert_includes state[:planted][:plants], "scenario=planted"
    assert_operator state[:planted][:less_ha], :>=, 0
    assert_operator state[:planted][:less_valleys] || 0, :>=, 0
    assert_not_includes state.to_json, "highest_flows"
  end

  test "regenerated, the soils drink more and woods stand along the brook" do
    stub_storm
    @territory.update!(boundary: commune_square(size: 0.004))
    Flood::Build.new(@storm).call
    planted, regenerated = %w[planted regenerated].map { |scenario| @territory.storms.create!(storm: "2021-07", scenario:).tap { |storm| Flood::Build.new(storm).call } }

    made = regenerated.reload.state[:works]
    assert_operator made["bank_ha"], :>, 0
    assert_operator made["brook_m"], :>, 0
    assert_equal({ "rate" => 1.5, "storage" => 2 }, made["soils"])
    assert_operator made["flooded_woods_ha"], :<=, regenerated.metadata["most"]
    assert_equal [ 0, nil ], planted.reload.state[:works].values_at("bank_ha", "soils")
    assert_operator regenerated.metadata["balance"]["soil"], :>, planted.metadata["balance"]["soil"]
    assert_in_delta 0, regenerated.metadata["balance"]["off"], regenerated.metadata["balance"]["rain"] / 1000

    state = Flood::Status.new(@territory.reload).of("2021-07")
    assert_includes state[:regenerated][:plants], "scenario=regenerated"
    assert_operator state[:regenerated][:less_ha], :>=, 0
  end

  test "the neighbours too, all the land around is planted, the maquette shows the commune's" do
    stub_storm
    @territory.update!(boundary: commune_square(size: 0.002))
    alone, together = %w[regenerated neighbours].map { |scenario| @territory.storms.create!(storm: "2021-07", scenario:).tap { |storm| Flood::Build.new(storm).call } }
    assert_operator together.state[:works]["farm_ha"], :>, alone.state[:works]["farm_ha"] * 2
    assert_equal 0, together.state[:works]["around_km2"], "40 ha"
    trees = [ alone, together ].map { |storm| storm.tile_index.keys.grep(/plants/).sum { |key| ActiveSupport::Gzip.decompress(storm.plants(key.delete_prefix("plants/"))).unpack1("V") } }
    assert_operator trees.last, :<, trees.first * 1.5
  end

  test "nothing without the detailed model, nor in a region that publishes no gauges" do
    @territory.model.update!(built_at: nil)
    assert_raises(Flood::Build::Failure) { Flood::Build.new(@storm).call }
    @territory.region.update!(settings: @territory.region.settings.except("flood"))
    assert_raises(Flood::Build::Failure) { Flood::Build.new(TerritoryStorm.find(@storm.id)).call }
  end

  private
    # How many points of a sheet have standing water.
    def standing(bytes, points) = ActiveSupport::Gzip.decompress(bytes).tap { |raw| assert_equal points * 3, raw.bytesize }.unpack("v#{points}").count(&:positive?)
end

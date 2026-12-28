require "test_helper"
require "test_helpers/territories_test_helper"
require "test_helpers/flood_test_helper"

class Flood::BuildTest < ActiveSupport::TestCase
  setup do
    @territory = make_valley(make_team("Semisto", admin: users(:michael)))
    @storm = @territory.storms.create!(storm: "2021-07")
  end

  test "the rain runs down to the stream, and every drop is counted" do
    stub_storm(rain: [ 300, 200, 0, 0 ])
    Flood::Build.new(@storm).call
    @storm.reload
    assert_equal [ "ready", 4 ], [ @storm.status, @storm.metadata["hours"] ]
    balance = @storm.metadata["balance"]
    assert_operator balance["rain"], :>, 0
    assert_in_delta 0, balance["off"], (balance["rain"] + balance["inflow"]) / 1000

    place = @storm.metadata["place"]
    points = place["cols"] * place["rows"]
    wet = standing(@storm.sheet("1"), points)
    assert_operator wet, :>, 0, "the rain gathers along the stream"
    raining, *, later = @storm.metadata["flooded_ha"]
    assert_operator raining, :>, later, "it floods, then runs off"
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

  test "a team's plan puts each work where the land asks for it, and the same rain does less" do
    regenerated = plan_after_the_storm

    made = regenerated.state[:works]
    assert_operator made["basins"], :>, 0, "above the house by the stream"
    assert_equal 1, made["links"], "the two woods are joined"
    %w[bank_ha brook_m forest_ha orchard_ha alley_ha edge_ha hedge_m row_m town_m3].each { |figure| assert_operator made[figure], :>, 0, figure }
    assert_operator made["homes_share"].last, :>, made["homes_share"].first
    assert_equal({ "rate" => 1.5, "storage" => 2 }, made["soils"])
    assert_equal({ "kg_ha" => 7_000, "kg_person" => 70, "people" => (made["orchard_ha"] * 100).round(-2) }, made["food"]["orchard"])
    assert_equal({ "kg_ha" => 1_000, "kg_person" => 20, "field" => "alley", "people" => (made["alley_ha"] * 50).round(-2) }, made["food"]["alley_nuts"])
    assert_operator made["welcome_ha"], :<=, regenerated.metadata["most"]

    before, after = [ @storm.reload, regenerated ].map { |storm| storm.metadata["balance"] }
    assert_operator after["soil"], :>, before["soil"]
    assert_operator after["out"], :<, before["out"]
    assert_in_delta 0, after["off"], after["rain"] / 1000
    state = Flood::Status.new(@territory.reload)
    assert_includes state.of("2021-07")[:regenerated][:drawing], "sheets/plan?"
    assert_not_includes state.as_mcp.to_json, "sheets/plan"
    assert_equal [ { key: "giser", url: "https://example.org/giser" } ], state.of("2021-07")[:partners]
  end

  test "what the plan changes is said place by place, against the storm's own water" do
    regenerated = plan_after_the_storm
    change = regenerated.state[:change]
    assert_equal [ 1, 1, 0 ], change.values_at("houses", "houses_lower", "houses_higher"), "its shed does not count"
    place = change["places"].first
    assert_equal [ "Le Fond", 1 ], place.values_at("place", "houses"), "not the farm, which is somebody's"
    assert_operator place["cm"], :<, 0
    assert_equal [ "Le Fond" ], change["hit"].pluck("place")
    assert_empty change["higher"]
    assert_operator change["lower_ha"], :>, 0
    assert_operator change["let_in_ha"], :>, 0, "in the basin, on purpose"
    assert_in_delta @storm.reload.metadata["most"], change["before_ha"], 0.3

    place = regenerated.metadata["place"]
    assert_equal place["cols"] * place["rows"] * 3, ActiveSupport::Gzip.decompress(regenerated.sheet("change")).bytesize
    assert_nil @storm.state[:change], "nothing to set it against"
  end

  test "without the storm's own water, nothing is compared" do
    stub_storm
    stub_countryside
    @territory.update!(boundary: valley_boundary)
    regenerated = @territory.storms.create!(storm: "2021-07", scenario: "regenerated").tap { |storm| Flood::Build.new(storm).call }
    assert_equal "ready", regenerated.reload.status
    assert_nil regenerated.state[:change]
    first = regenerated.state[:pilots]["valleys"].first
    assert_equal [ false, true ], first.values_at("storm", "summer").map { |storm| storm.key?("houses") }, "the summer storm needs no other"
    assert_nil regenerated.sheet("change")
  end

  test "the plan is drawn where it goes, each work named, with places to visit" do
    regenerated = plan_after_the_storm

    drawn = drawn(regenerated)
    assert_empty %w[wood soils wet link edge basin dam forest orchard alley rows hedge row crest spot] - drawn.keys
    drawn.each { |kind, features| assert within_commune?(features), kind }
    basin = drawn["basin"].first["properties"]
    assert_operator basin["m3"], :>, 0
    assert_equal 1, basin["houses"]
    assert_equal basin.except("kind"), drawn["dam"].first["properties"].except("kind")
    crest = drawn["crest"].first
    assert_equal crest["geometry"]["coordinates"].size, crest["properties"]["grounds"].size
    assert crest["properties"]["grounds"].all? { |ground| ground <= crest["properties"]["top"] }, "the land under a dam lies under its top"
    assert_equal %w[berry fruit hazel nut], drawn["rows"].map { |row| row["properties"]["species"] }.sort
    spots = drawn["spot"].map { |spot| spot["properties"] }.group_by { |spot| spot["work"] }
    assert_empty %w[basin wet link forest orchard alley pond] - spots.keys
    assert_equal [ basin["m3"], "Le Fond" ], spots["basin"].first.values_at("m3", "place")

    visits = regenerated.state[:works]["visits"].index_by { |place| place["kind"] }
    assert_equal %w[basin wet hedge alley orchard forest link town], visits.keys - %w[garden]
    # The one house, and the 16 mm of rain its roof keeps.
    assert_operator visits["town"]["ha"], :>, 0
    assert_in_delta visits["town"]["ha"] * 160, visits["town"]["m3"], 1
    assert_nil visits["town"]["place"]
    assert_operator visits["hedge"]["drained_ha"], :>, 0
    assert_in_delta 1.8 * 1.4, visits["forest"]["ha"], 0.3
  end

  test "the small valleys where to start are replayed alone, with the plan and without" do
    regenerated = plan_after_the_storm
    pilots = regenerated.state[:pilots]
    assert_equal 35, pilots["summer_mm"]
    valleys = pilots["valleys"]
    assert_operator valleys.size, :>, 0
    valleys.each { |valley| assert_operator valley["km2"], :<=, 0.5 }
    first = valleys.first
    assert_equal [ "Le Fond", "Ry" ], first.values_at("place", "stream")
    assert_operator first["inside"], :>=, 0.5
    assert_operator first["fields"], :>, 0
    assert_operator first["farm_ha"], :>, 0
    %w[hedge_m row_m].each { |figure| assert_operator first["works"][figure], :>, 0, figure }
    %w[storm summer].each do |storm|
      assert_operator first[storm]["less_peak"], :>, 0, storm
      assert_operator first[storm]["houses_with"], :<=, first[storm]["houses"], storm
    end
    assert_equal 1, first["storm"]["houses"], "the house by the stream"
    figures = valleys.map { |valley| valley["summer"].then { |summer| summer["houses"] - summer["houses_with"] } }
    assert_equal figures.sort.reverse, figures

    outlines = drawn(regenerated)["pilot"]
    assert_equal valleys.pluck("valley").sort, outlines.map { |outline| outline["properties"]["valley"] }.sort
    assert within_commune?(outlines)
    assert_not_includes regenerated.metadata.to_json, FloodTestHelper::MEASURED.to_s
  end

  test "the neighbours too, all the land around is planted, the maquette shows the commune's" do
    stub_storm
    stub_countryside
    @territory.update!(boundary: commune_square(size: 0.002))
    alone, together = %w[regenerated neighbours].map { |scenario| @territory.storms.create!(storm: "2021-07", scenario:).tap { |storm| Flood::Build.new(storm).call } }
    assert_operator together.state[:works]["farm_ha"], :>, alone.state[:works]["farm_ha"] * 2
    assert_equal 0, together.state[:works]["around_km2"], "40 ha"
    assert_nil together.state[:pilots], "they are the commune's own"
    assert_operator together.state[:works]["hedge_m"], :>, alone.state[:works]["hedge_m"]
    drawn(together).slice("wet", "hedge", "row").each { |kind, features| assert within_commune?(features), kind }
  end

  test "nothing without the detailed model, nor in a region that publishes no gauges" do
    @territory.model.update!(built_at: nil)
    assert_raises(Flood::Build::Failure) { Flood::Build.new(@storm).call }
    @territory.region.update!(settings: @territory.region.settings.except("flood"))
    assert_raises(Flood::Build::Failure) { Flood::Build.new(TerritoryStorm.find(@storm.id)).call }
  end

  private
    # A rain that reaches the house by the stream, then the plan against it.
    def plan_after_the_storm
      stub_storm(rain: [ 300, 200, 0, 0 ])
      stub_countryside
      @territory.update!(boundary: valley_boundary)
      regenerated = @territory.storms.create!(storm: "2021-07", scenario: "regenerated")
      [ @storm, regenerated ].each { |storm| Flood::Build.new(storm).call }
      regenerated.reload
    end

    def drawn(storm) = JSON.parse(ActiveSupport::Gzip.decompress(storm.sheet("plan"))).fetch("features").group_by { |feature| feature.dig("properties", "kind") }

    # Within some metres of its box: outlines are smoothed.
    def within_commune?(features)
      west, south, east, north = @territory.reload.bbox
      features.all? { |feature| feature["geometry"]["coordinates"].flatten.each_slice(2).all? { |lng, lat| lng.between?(west - 0.0003, east + 0.0003) && lat.between?(south - 0.0002, north + 0.0002) } }
    end

    # How many points of a sheet have standing water.
    def standing(bytes, points) = ActiveSupport::Gzip.decompress(bytes).tap { |raw| assert_equal points * 3, raw.bytesize }.unpack("v#{points}").count(&:positive?)
end

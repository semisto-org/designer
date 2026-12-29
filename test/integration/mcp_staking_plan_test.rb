require "test_helper"
require "test_helpers/mcp_test_helper"
require "test_helpers/field_day_helper"

# get_staking_plan: the stakes of a work, for the person's own AI.
class McpStakingPlanTest < ActionDispatch::IntegrationTest
  include McpTestHelper
  include FieldDayHelper

  setup do
    travel_to Time.zone.local(2026, 12, 29, 12)
    @map = field_map
    house(@map)
    walnut(@map)
    @swale = swale(@map)
    @token = personal_token(users(:michael))
  end

  test "each stake has two tapes from what already stands there, as PostGIS measures them" do
    data, error = call_tool(@token, "get_staking_plan", { map_id: @map.id, feature_ids: [ @swale.id ] })
    refute error
    assert_equal [ "La baissière", "line", true ], data.values_at("name", "shape", "has_to_be_level")
    fixed = data["fixed_points"]
    data["stakes"].each do |stake|
      assert_in_delta postgis(stake["position"], fixed.dig("a", "position")), stake["from_a_m"], 0.011
      assert_in_delta postgis(stake["position"], fixed.dig("b", "position")), stake["from_b_m"], 0.011
    end
    assert_equal data["stakes"].last["along_m"], data["length_m"]
    assert_equal "2027-01-02", data["saturday"]
    assert_includes data["to_check"].pluck("key"), "level"
    assert_equal "get_staking_plan", AiAction.last.tool
  end

  test "other fixed points and another spacing, among those that exist" do
    first, = call_tool(@token, "get_staking_plan", { map_id: @map.id, feature_ids: [ @swale.id ] })
    keys = first["fixed_points"]["others"].pluck("key").first(2)
    data, error = call_tool(@token, "get_staking_plan", { map_id: @map.id, feature_ids: [ @swale.id ], fixed_points: keys, spacing_m: 10 })
    refute error
    assert_equal keys, [ data.dig("fixed_points", "a", "key"), data.dig("fixed_points", "b", "key") ]
    assert_equal 10, data["spacing_m"]
    assert_operator data["stakes"].size, :<, first["stakes"].size
  end

  test "a work of another map, a pipe and a map one has no part in are refused" do
    pipe = @map.features.create!(layer: "networks", kind: "water_pipe", geometry: line_of([ -20, 5 ], [ 20, 5 ]))
    text, error = call_tool(@token, "get_staking_plan", { map_id: @map.id, feature_ids: [ pipe.id ] })
    assert error
    assert_match(/piquets/, text)

    elsewhere = swale(field_map(relief: false))
    _, error = call_tool(@token, "get_staking_plan", { map_id: @map.id, feature_ids: [ elsewhere.id ] })
    assert error

    stranger = personal_token(users(:bob))
    _, error = call_tool(stranger, "get_staking_plan", { map_id: @map.id, feature_ids: [ @swale.id ] })
    assert error
  end

  test "a pipe in the way: named to an editor's AI, only said to be there for a viewer's" do
    pipe = @map.features.create!(layer: "networks", kind: "water_pipe", name: "Conduite secrète", geometry: line_of([ 2, -10 ], [ 2, 10 ]))
    data, = call_tool(@token, "get_staking_plan", { map_id: @map.id, feature_ids: [ @swale.id ] })
    assert_equal [ [ "water_pipe", "Conduite secrète", true, [ [ 5, 6 ] ] ] ], data["networks"].map { _1.values_at("kind", "name", "crosses", "between_stakes") }

    @map.memberships.create!(user: users(:alice), role: "viewer")
    data, error = call_tool(personal_token(users(:alice)), "get_staking_plan", { map_id: @map.id, feature_ids: [ @swale.id ] })
    refute error
    assert data["known_network_near"]
    refute data.key?("networks")
    refute_match(/secrète|water_pipe|\b#{pipe.id}\b/, data.to_json)
  end

  test "a long line comes page by page, its far stakes measured from stakes already in" do
    long = @map.features.create!(layer: "access", kind: "path", geometry: line_of([ -20, -12 ], [ 180, -12 ]), properties: { "planned" => true })
    data, = call_tool(@token, "get_staking_plan", { map_id: @map.id, feature_ids: [ long.id ], spacing_m: 5, part: 2 })
    assert_equal({ "n" => 2, "of" => 2, "from" => 21, "to" => 41, "total" => 41 }, data["part"])
    assert_equal (21..41).to_a, data["stakes"].pluck("n")
    first, = call_tool(@token, "get_staking_plan", { map_id: @map.id, feature_ids: [ long.id ], spacing_m: 5 })
    relayed = first["stakes"].select { _1["from_stakes"] }
    assert_equal first["reach"].values_at("from_stakes_already_in", "sighted_along_two_stakes").flatten.sort, relayed.pluck("n")
    assert relayed.any?
  end

  test "nothing to measure from: no tapes, and the levels all the same" do
    @map.features.where(layer: "existing").delete_all
    data, error = call_tool(@token, "get_staking_plan", { map_id: @map.id, feature_ids: [ @swale.id ] })
    refute error
    assert_nil data.dig("fixed_points", "a")
    assert(data["stakes"].none? { _1.key?("from_a_m") })
    assert(data["stakes"].all? { _1.key?("level_m") })
  end

  test "the implementation plan says what to begin with this Saturday, only when asked" do
    data, = call_tool(@token, "get_implementation_plan", { map_id: @map.id })
    refute data.key?("this_saturday")

    data, error = call_tool(@token, "get_implementation_plan", { map_id: @map.id, this_saturday: true })
    refute error
    step = data.dig("this_saturday", "first").first
    assert_equal [ "stake", [ @swale.id ], true ], step.values_at("do", "feature_ids", "can_be_staked")
    assert_equal "2027-01-02", data.dig("this_saturday", "date")
  end
end

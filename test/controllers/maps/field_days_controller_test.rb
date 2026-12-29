require "test_helper"
require "test_helpers/field_day_helper"

class Maps::FieldDaysControllerTest < ActionDispatch::IntegrationTest
  include FieldDayHelper

  setup do
    @map = field_map
    house(@map)
    walnut(@map)
    @swale = swale(@map)
    @map.memberships.create!(user: users(:alice), role: "viewer")
  end

  test "a viewer reads the day, the stakes and the page, and writes nothing" do
    sign_in_as users(:alice)
    get map_field_day_path(@map), as: :json
    assert_response :success
    assert_equal [ @swale.id ], response.parsed_body["board"]["first"].first["featureIds"]
    get map_staking_path(@map, features: @swale.id), as: :json
    assert_response :success
    assert_equal 9, response.parsed_body["staking"]["stakes"].size
    get map_staking_path(@map, features: @swale.id), headers: inertia_headers
    assert_equal "maps/stakings/show", response.parsed_body["component"]

    assert_no_difference(-> { Task.count }) do
      post map_staking_path(@map), params: { features: [ @swale.id ] }, as: :json
      assert_response :forbidden
      post map_field_day_path(@map), params: { task: { title: "Voir", feature_ids: [ @swale.id ] } }, as: :json
      assert_response :forbidden
    end
    assert_nil @swale.reload.properties["staking"]
  end

  test "someone who is not on the map finds nothing there" do
    sign_in_as users(:alice)
    @map.memberships.destroy_all
    [ map_field_day_path(@map), map_staking_path(@map, features: @swale.id) ].each do |path|
      get path, as: :json
      assert_response :not_found
    end
    post map_staking_path(@map), params: { features: [ @swale.id ] }, as: :json
    assert_response :not_found
    post map_field_day_path(@map), params: { task: { title: "Voir" } }, as: :json
    assert_response :not_found
  end

  test "an editor takes the stakes away, then asks one more thing of the land" do
    @map.memberships.find_by!(user: users(:alice)).update!(role: "editor")
    sign_in_as users(:alice)
    post map_staking_path(@map), params: { features: [ @swale.id ], spacing: 10, on: "2027-02-06", doubts: %w[soil] }, as: :json
    assert_response :created
    body = response.parsed_body
    assert_equal [ "2027-02-06" ], [ body["tasks"].first["dueOn"] ]
    assert_equal 2, body["tasks"].size
    assert body["staking"]["kept"]
    assert_equal @swale.reload.lock_version, body["feature"]["properties"]["lockVersion"]
    assert_equal users(:alice), @swale.updated_by

    post map_field_day_path(@map), params: { task: { doubt: "level", feature_ids: [ @swale.id ] } }, as: :json
    assert_response :created
    assert_equal "doubt_level", response.parsed_body["task"]["key"]
    post map_field_day_path(@map), params: { task: { title: "Prendre la masse", feature_ids: [ @swale.id ], due_on: "2027-02-06" } }, as: :json
    assert_response :created
    assert_equal [ @swale.id ], response.parsed_body["task"]["features"].map { _1["id"] }
    post map_field_day_path(@map), params: { task: { title: " ", feature_ids: [ @swale.id ] } }, as: :json
    assert_response :unprocessable_content
  end

  test "an element of another map, a pipe or a silly question is refused with a word, not a crash" do
    sign_in_as users(:michael)
    other = field_map
    theirs = swale(other)
    pipe = @map.features.create!(layer: "networks", kind: "water_pipe", geometry: line_of([ 0, 0 ], [ 5, 5 ]), properties: { "planned" => true })
    [ theirs.id, pipe.id, 0, "x" ].each do |id|
      get map_staking_path(@map, features: id), as: :json
      assert_response :unprocessable_content
      assert response.parsed_body["message"].present?
      post map_staking_path(@map), params: { features: [ id ] }, as: :json
      assert_response :unprocessable_content
    end
    get map_staking_path(@map, features: @swale.id, a: "999:9", b: "'; --", spacing: "-3", on: "hier"), as: :json
    assert_response :success, "unknown fixed points fall back on ours"
    post map_field_day_path(@map), params: { task: { title: "Voir", feature_ids: [ theirs.id ] } }, as: :json
    assert_empty Array(response.parsed_body["task"]["features"])
  end

  test "an archived map is read, not written" do
    @map.archive! if @map.respond_to?(:archive!)
    sign_in_as users(:michael)
    get map_field_day_path(@map), as: :json
    assert_response :success
    post map_staking_path(@map), params: { features: [ @swale.id ] }, as: :json
    assert_response :forbidden
  end
end

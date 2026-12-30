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

  test "the same work put on the list twice is one line, whatever the language" do
    sign_in_as @map.owner
    [ "Creuser : Baissière", "Graven: Baissière" ].each do |title|
      post map_field_day_path(@map), params: { task: { title:, act: "dig", feature_ids: [ @swale.id ] } }, as: :json
      assert_response :created
    end
    assert_equal [ "Creuser : Baissière" ], @map.tasks.where(key: "field_dig").pluck(:title)
    @map.tasks.find_by(key: "field_dig").update!(completed_at: Time.current)
    assert_difference(-> { @map.tasks.count }) do
      post map_field_day_path(@map), params: { task: { title: "Creuser : Baissière", act: "dig", feature_ids: [ @swale.id ] } }, as: :json
    end
  end

  # A line of one's own is about no element: the page reads its list all the same.
  test "every task of the day says all the page reads, a line of one's own too" do
    sign_in_as @map.owner
    post map_field_day_path(@map), params: { task: { title: "Regarder la clôture du fond" } }, as: :json
    assert_response :created
    body = response.parsed_body
    get map_field_day_path(@map), as: :json
    [ body["task"], *body["board"]["tasks"], *response.parsed_body["board"]["tasks"] ].each do |task|
      assert_equal [], task["features"], "an empty list, never nothing"
      assert_empty %w[id title notes key dueOn completedAt completedBy assignee] - task.keys
    end
    post map_staking_path(@map), params: { features: [ @swale.id ] }, as: :json
    assert_equal [ [ @swale.id ] ], response.parsed_body["tasks"].map { |task| task["features"].map { _1["id"] } }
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

  test "a pipe in the way is named on the screen of who may see it, and nowhere else" do
    pipe = @map.features.create!(layer: "networks", kind: "water_pipe", name: "Conduite secrète", geometry: line_of([ 2, -10 ], [ 2, 10 ]))
    secret = /Conduite secrète|water_pipe|"id":#{pipe.id}\b/
    membership = @map.memberships.find_by!(user: users(:alice))
    sign_in_as users(:alice)
    get map_staking_path(@map, features: @swale.id), as: :json
    assert response.parsed_body["knownNetwork"]
    refute response.parsed_body.key?("networks")
    refute_match secret, response.body

    membership.update!(role: "editor")
    get map_staking_path(@map, features: @swale.id), as: :json
    assert_equal [ [ "water_pipe", [ [ 5, 6 ] ] ] ], response.parsed_body["networks"].map { _1.values_at("kind", "spots") }
    get map_staking_path(@map, features: @swale.id), headers: inertia_headers
    assert response.parsed_body.dig("props", "page", "knownNetwork"), "the page to print says that there is one"
    refute_match secret, response.body
    post map_staking_path(@map), params: { features: [ @swale.id ], doubts: %w[cables] }, as: :json
    assert_response :created
    Task.last(2).each { |task| refute_match secret, task.to_json }
    refute_match secret, @swale.reload.properties.to_json
    get map_field_day_path(@map), as: :json
    refute_match secret, response.body
  end

  test "the page of a long line asks for its next stretch, and says which it is" do
    long = @map.features.create!(layer: "access", kind: "path", geometry: line_of([ -20, -12 ], [ 180, -12 ]), properties: { "planned" => true })
    sign_in_as users(:michael)
    get map_staking_path(@map, features: long.id, spacing: 5, part: 2), as: :json
    assert_equal [ 2, 2, 21, 41, 41 ], response.parsed_body.dig("staking", "part").values_at("n", "of", "from", "to", "total")
    get map_staking_path(@map, features: long.id, spacing: 5, part: 99), as: :json
    assert_equal 2, response.parsed_body.dig("staking", "part", "n")
  end

  test "the phases are looked at, kept, then taken back, by an editor alone" do
    path = map_field_day_phasing_path(@map)
    sign_in_as users(:alice)
    get path, as: :json
    assert_response :forbidden
    post path, params: { seen: "" }, as: :json
    assert_response :forbidden
    delete path, params: { made: {} }, as: :json
    assert_response :forbidden

    sign_in_as users(:michael)
    assert_no_difference(-> { ImplementationPhase.count }) { get path, as: :json }
    assert_response :success
    phasing = response.parsed_body["phasing"]
    assert_equal [ "swale" ], phasing["phases"].sole["works"].map { _1["kind"] }

    post path, params: { seen: "older" }, as: :json
    assert_response :conflict
    assert_equal phasing["seen"], response.parsed_body.dig("phasing", "seen"), "the plan as it is now comes back with the refusal"

    properties = @swale.reload.properties
    post path, params: { seen: phasing["seen"] }, as: :json
    assert_response :created
    body = response.parsed_body
    assert_equal body["made"]["phases"], body["board"]["phases"].map { _1["id"] }
    assert_equal users(:michael), @swale.reload.updated_by

    delete path, params: { made: body["made"] }, as: :json
    assert_response :success
    assert_empty response.parsed_body["board"]["phases"]
    assert_equal properties, @swale.reload.properties
  end

  test "phases of another map are out of reach" do
    other = field_map
    theirs = other.implementation_phases.create!(key: "earth", name: "La terre", starts_on: "2027-08-01", ends_on: "2027-10-31")
    sign_in_as users(:michael)
    delete map_field_day_phasing_path(@map), params: { made: { phases: [ theirs.id ], taken: { theirs.id => [ @swale.id ] }, tasks: [ { id: 1, from: "x", to: "y" } ] } }, as: :json
    assert ImplementationPhase.exists?(theirs.id)
  end

  test "what is asked from « Par quoi commencer » says which gesture it is" do
    sign_in_as users(:michael)
    keys = %w[plant stake destroy].map do |act|
      post map_field_day_path(@map), params: { task: { title: "Une chose", act:, feature_ids: [ @swale.id ] } }, as: :json
      response.parsed_body["task"]["key"]
    end
    assert_equal [ "field_plant", nil, nil ], keys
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

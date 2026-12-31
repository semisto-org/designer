require "test_helper"

class Maps::IdeasControllerTest < ActionDispatch::IntegrationTest
  POINT = { "type" => "Point", "coordinates" => [ 4.907, 50.341 ] }.freeze

  setup do
    @map = maps(:ahinvaux)
    @map.features.destroy_all
    @plan = @map.variants.create!(name: "Projet 1")
    @tree = @map.features.create!(layer: "plants", kind: "plant", variant: @plan, geometry: POINT, properties: { "species_id" => plant_species(:apple).id })
  end

  def admin!(user) = users(user).update!(admin: true)

  def go_and_see(question, **more) = post(outside_map_ideas_path(@map), params: { outside: { question:, notes: "Après une grosse pluie.", **more } }, as: :json)

  def step(token: SecureRandom.uuid, **act) = post(map_ideas_path(@map), params: { step: { token:, **act } }, as: :json)

  test "for anyone but an admin it does not exist" do
    sign_in_as users(:michael)
    get map_ideas_path(@map), as: :json
    assert_response :not_found
    get thrown_map_ideas_path(@map), as: :json
    assert_response :not_found
    assert_no_difference(-> { MapVariant.count }) { step(do: "begin") }
    assert_response :not_found
    step(do: "throw", id: @plan.id)
    assert_response :not_found
    assert_equal 1, @plan.features.count
  end

  test "an admin who only reads the map starts nothing; a stranger finds nothing" do
    admin!(:alice)
    @map.memberships.where(user: users(:alice)).destroy_all
    @map.memberships.create!(user: users(:alice), role: "viewer")
    sign_in_as users(:alice)
    assert_no_difference(-> { MapVariant.count }) { step(do: "begin") }
    assert_response :forbidden

    @map.memberships.where(user: users(:bob)).destroy_all
    admin!(:bob)
    sign_in_as users(:bob)
    step(do: "begin")
    assert_response :not_found
  end

  test "something to go and see is noted once per question: another tab, a reload, the other language; by an editor only" do
    admin!(:michael)
    sign_in_as users(:michael)
    get map_ideas_path(@map), as: :json
    assert_empty response.parsed_body["outside"]

    go_and_see("water", title: "Voir où passe l'eau", feature_ids: [ @tree.id, 0 ])
    assert_response :created
    task = @map.tasks.find(response.parsed_body.dig("noted", "taskId"))
    assert_equal [ "Voir où passe l'eau", "field", [ @tree.id ] ], [ task.title, task.task_list.key, task.features.map(&:id) ]

    go_and_see("water", title: "Kijken waar het water loopt")
    assert_response :ok
    assert_equal task.id, response.parsed_body.dig("noted", "taskId")
    go_and_see("shade:zone:potager", title: "Regarder l'ombre à midi")
    assert_response :created
    assert_equal 2, @map.tasks.where("key LIKE 'ideas:%'").count

    task.update!(completed_at: Time.current)
    get map_ideas_path(@map), as: :json
    assert_equal({ "water" => true, "shade:zone:potager" => false }, response.parsed_body["outside"].transform_values { _1["done"] })

    # Deleted by a person, it can be noted again.
    task.destroy!
    go_and_see("water", title: "Voir où passe l'eau")
    assert_response :created
    go_and_see("the moon", title: "?")
    assert_response :bad_request

    @map.memberships.where(user: users(:alice)).destroy_all
    @map.memberships.create!(user: users(:alice), role: "viewer")
    admin!(:alice)
    sign_in_as users(:alice)
    assert_no_difference(-> { Task.count }) { go_and_see("stakes", title: "Planter des piquets") }
    assert_response :forbidden
    users(:alice).update!(admin: false)
    go_and_see("stakes", title: "Planter des piquets")
    assert_response :not_found
  end

  test "another idea from the one looked at, then what each asks to buy" do
    admin!(:michael)
    sign_in_as users(:michael)
    assert_difference(-> { MapVariant.count } => 1, -> { MapFeature.count } => 1) { step(do: "begin", from: @plan.id) }
    assert_response :created
    made = response.parsed_body
    assert_equal [ @plan.id, made.dig("idea", "id") ], made["variants"].pluck("id")
    assert_equal [ made.dig("idea", "id") ], made["features"].map { _1.dig("properties", "variant_id") }
    assert_equal @plan.id, @tree.reload.variant_id
    assert @plan.reload.retained?

    get map_ideas_path(@map), as: :json
    assert_response :success
    assert_equal [ 1, 1 ], response.parsed_body["needs"].values_at(@plan.id.to_s, made.dig("idea", "id").to_s).pluck("plants")
  end

  test "an idea of another place is not copied; one too many is refused with a word" do
    admin!(:michael)
    sign_in_as users(:michael)
    other = Map.create!(name: "Ailleurs", owner: users(:michael), region: regions(:wallonia)).variants.create!(name: "Projet 1")
    step(do: "begin", from: other.id)
    assert_response :created
    # From the plan of this place instead.
    assert_equal 1, response.parsed_body["features"].size

    @map.variants.create!(name: "Idée #{@map.variants.count + 1}") while @map.variants.count < MapVariant::MAX_PER_MAP
    step(do: "begin")
    assert_response :unprocessable_entity
    assert response.parsed_body["message"].present?
  end

  test "an idea thrown away is among those one can take back, and comes back with its elements" do
    admin!(:michael)
    sign_in_as users(:michael)
    idea = Ideas::Start.new(map: @map, by: users(:michael)).call
    own = idea.features.sole
    step(do: "throw", id: idea.id)
    assert_response :created
    assert_equal [ [ @plan.id ], [ own.id ] ], [ response.parsed_body["variants"].pluck("id"), response.parsed_body["removed"] ]

    get thrown_map_ideas_path(@map), as: :json
    assert_equal [ [ idea.id, idea.name ] ], response.parsed_body["thrown"].map { _1.values_at("id", "name") }

    step(do: "back", id: idea.id)
    assert_equal [ own.id ], response.parsed_body["features"].pluck("id")
    get thrown_map_ideas_path(@map), as: :json
    assert_empty response.parsed_body["thrown"]
  end

  test "an idea whose beginning is undone is not among those one threw away; done again, it is there with what it is a copy of" do
    admin!(:michael)
    sign_in_as users(:michael)
    step(do: "begin", from: @plan.id)
    begun = response.parsed_body
    copy = begun["features"].sole["id"]
    assert_equal({ copy.to_s => @tree.id }, begun["origins"])

    step(do: "throw", id: begun.dig("idea", "id"), own: true)
    get thrown_map_ideas_path(@map), as: :json
    assert_empty response.parsed_body["thrown"]
    step(do: "back", id: begun.dig("idea", "id"))
    assert_equal [ [ copy ], { copy.to_s => @tree.id } ], [ response.parsed_body["features"].pluck("id"), response.parsed_body["origins"] ]
    # Thrown away on purpose later on, it is one of them.
    step(do: "throw", id: begun.dig("idea", "id"))
    get thrown_map_ideas_path(@map), as: :json
    assert_equal [ begun.dig("idea", "id") ], response.parsed_body["thrown"].pluck("id")
  end

  test "what cannot be done is said, what cannot be read is refused" do
    admin!(:michael)
    sign_in_as users(:michael)
    step(do: "keep", id: 0)
    assert_response :unprocessable_entity
    assert_equal I18n.t("relief_ideas.refused.gone"), response.parsed_body["message"]
    step(do: "erase", id: @plan.id)
    assert_response :bad_request
  end

  test "which elements are the same thing is told to the comparison, and nowhere else" do
    admin!(:michael)
    sign_in_as users(:michael)
    twin = Ideas::Start.new(map: @map, by: users(:michael)).call.features.sole
    get map_ideas_path(@map), as: :json
    assert_equal({ twin.id.to_s => @tree.id }, response.parsed_body["origins"])

    assert_no_match(/origin/, twin.reload.as_geojson.to_json)
    get map_features_path(@map), as: :json
    assert_no_match(/origin_id/, response.body)
  end
end

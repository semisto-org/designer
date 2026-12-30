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

  test "for anyone but an admin it does not exist" do
    sign_in_as users(:michael)
    get map_ideas_path(@map), as: :json
    assert_response :not_found
    assert_no_difference(-> { MapVariant.count }) { post map_ideas_path(@map), as: :json }
    assert_response :not_found
  end

  test "an admin who only reads the map starts nothing; a stranger finds nothing" do
    admin!(:alice)
    @map.memberships.where(user: users(:alice)).destroy_all
    @map.memberships.create!(user: users(:alice), role: "viewer")
    sign_in_as users(:alice)
    assert_no_difference(-> { MapVariant.count }) { post map_ideas_path(@map), as: :json }
    assert_response :forbidden

    @map.memberships.where(user: users(:bob)).destroy_all
    admin!(:bob)
    sign_in_as users(:bob)
    post map_ideas_path(@map), as: :json
    assert_response :not_found
  end

  test "another idea from the one looked at, then what each asks to buy" do
    admin!(:michael)
    sign_in_as users(:michael)
    assert_difference(-> { MapVariant.count } => 1, -> { MapFeature.count } => 1) { post map_ideas_path(@map), params: { from: @plan.id }, as: :json }
    assert_response :created
    made = response.parsed_body
    assert_equal [ @plan.id, made["id"] ], made["variants"].pluck("id")
    assert_equal [ made["id"] ], made["features"].map { _1.dig("properties", "variant_id") }
    assert_equal @plan.id, @tree.reload.variant_id
    assert @plan.reload.retained?

    get map_ideas_path(@map), as: :json
    assert_response :success
    assert_equal [ 1, 1 ], response.parsed_body["needs"].values_at(@plan.id.to_s, made["id"].to_s).pluck("plants")
  end

  test "an idea of another place is not copied; one too many is refused with a word" do
    admin!(:michael)
    sign_in_as users(:michael)
    other = Map.create!(name: "Ailleurs", owner: users(:michael), region: regions(:wallonia)).variants.create!(name: "Projet 1")
    post map_ideas_path(@map), params: { from: other.id }, as: :json
    assert_response :created
    # From the plan of this place instead.
    assert_equal 1, response.parsed_body["features"].size

    @map.variants.create!(name: "Idée #{@map.variants.count + 1}") while @map.variants.count < MapVariant::MAX_PER_MAP
    post map_ideas_path(@map), as: :json
    assert_response :unprocessable_entity
    assert response.parsed_body["message"].present?
  end
end

require "test_helper"
require_relative "../../test_helpers/relief_test_helper"
require_relative "../../test_helpers/mcp_test_helper"

class Maps::FirstReliefsControllerTest < ActionDispatch::IntegrationTest
  include ReliefTestHelper
  include ActiveJob::TestHelper
  include McpTestHelper

  setup do
    configure_relief_region(regions(:wallonia), "chunk" => 20_000)
    @map = Map.create!(name: "Une adresse", owner: users(:michael), region: regions(:wallonia),
                       center: RGeo::Geographic.spherical_factory(srid: 4326).point(4.9, 50.34))
    @map.memberships.create!(user: users(:alice), role: "viewer")
  end

  def admin!(user = :michael) = users(user).update!(admin: true)

  test "for anyone but an admin it does not exist, on the server either" do
    sign_in_as users(:michael)
    assert_no_enqueued_jobs { post map_first_relief_path(@map), as: :json }
    assert_response :not_found
    get map_first_relief_path(@map), as: :json
    assert_response :not_found
    get buildings_map_first_relief_path(@map), as: :json
    assert_response :not_found
    get file_map_first_relief_path(@map, "grid")
    assert_response :not_found
    assert_nil @map.reload.first_terrain
  end

  test "an admin who only reads the map launches nothing; a stranger finds nothing" do
    admin!(:alice)
    sign_in_as users(:alice)
    assert_no_enqueued_jobs { post map_first_relief_path(@map), as: :json }
    assert_response :forbidden

    admin!(:bob)
    sign_in_as users(:bob)
    post map_first_relief_path(@map), as: :json
    assert_response :not_found
  end

  test "asked for, then followed to its files" do
    admin!
    sign_in_as users(:michael)
    stub_spw(surface: false, landcover: false)
    assert_enqueued_with(job: FirstReliefJob) { post map_first_relief_path(@map), as: :json }
    assert_response :accepted
    assert_equal "pending", response.parsed_body.dig("relief", "status")

    # One at a time: asked again, it says where the first one stands.
    assert_no_enqueued_jobs { post map_first_relief_path(@map), as: :json }
    assert_response :accepted

    perform_enqueued_jobs
    get map_first_relief_path(@map), as: :json
    relief = response.parsed_body["relief"]
    assert_equal "ready", relief["status"], relief["error"]
    assert_equal 4.0, relief["cellM"]
    get relief.dig("grid", "files", "grid")
    assert_response :success
    assert_equal relief.dig("grid", "cols") * relief.dig("grid", "rows") * 2, response.body.bytesize
    get relief["photoUrl"]
    assert_equal "image/jpeg", response.media_type

    # It is there: nothing is fetched twice, unless one wants to see wider.
    assert_no_enqueued_jobs { post map_first_relief_path(@map), as: :json }
    assert_response :success
    assert_enqueued_with(job: FirstReliefJob) { post map_first_relief_path(@map), params: { wide: true }, as: :json }
  end

  test "started again after a failure, the photo that did come is still said to be there" do
    admin!
    sign_in_as users(:michael)
    first = @map.create_first_terrain!(status: "failed", error: "Rien", metadata: { "wide" => false, "photo" => "there" })
    post map_first_relief_path(@map), as: :json
    assert_response :accepted
    assert_equal "there", first.reload.metadata["photo"]

    first.update!(status: "failed")
    post map_first_relief_path(@map), params: { wide: true }, as: :json
    assert_nil first.reload.metadata["photo"]
  end

  test "refused without an address, without a provider, and once the fine relief is there" do
    admin!
    sign_in_as users(:michael)
    @map.create_terrain!(status: "ready")
    post map_first_relief_path(@map), as: :json
    assert_response :conflict

    @map.terrain.destroy
    regions(:wallonia).update!(settings: {})
    post map_first_relief_path(@map), as: :json
    assert_response :unprocessable_entity
    assert_equal I18n.t("relief.errors.unavailable"), response.parsed_body["message"]

    configure_relief_region
    @map.update_columns(center: nil)
    post map_first_relief_path(@map), as: :json
    assert_equal I18n.t("relief_start.errors.no_place"), response.parsed_body["message"]
  end

  test "nothing else reads it: the page, the overview, the files and the water of the map" do
    @map.create_first_terrain!(status: "ready", metadata: {})
    sign_in_as users(:michael)
    get map_relief_path(@map), headers: inertia_headers
    assert_nil response.parsed_body.dig("props", "terrain")
    assert_not response.parsed_body["props"].key?("start"), "the page of someone else is the one of today"
    get map_terrain_path(@map), as: :json
    assert_nil response.parsed_body["terrain"]
    get file_map_relief_path(@map, "grid")
    assert_response :not_found
    get buildings_map_relief_path(@map)
    assert_response :not_found
  end

  test "the 3D page tells an admin who edits where the start stands, and nobody else" do
    start = lambda do |user|
      sign_in_as users(user)
      get map_relief_path(@map), headers: inertia_headers
      response.parsed_body.dig("props", "start")
    end
    admin!
    told = start.call(:michael)
    assert_equal({ "available" => true, "providerLabel" => "SPW de test", "hasPlace" => true, "relief" => nil }, told["first"])
    assert_nil told["sourceM"]
    # A relief read on Europe's thirty metres says so, for no figure to be drawn from it.
    @map.create_terrain!(status: "ready", provider: "copernicus_dem")
    assert_equal 30, start.call(:michael)["sourceM"]
    admin!(:alice)
    assert_nil start.call(:alice), "a viewer starts nothing"
  end

  test "over the MCP, get_map says honestly that only a first relief exists; no tool measures on it" do
    @map.create_first_terrain!(status: "ready", cell_size_m: 4)
    token = personal_token(users(:michael))
    told, = call_tool(token, "get_map", map_id: @map.id)
    assert_not told.key?("first_relief"), "someone who has not asked for the stroke hand sees no trace of it"

    admin!
    told, = call_tool(token, "get_map", map_id: @map.id)
    assert_equal 4.0, told.dig("first_relief", "cell_size_m")
    assert_equal I18n.t("mcp.notes.first_relief"), told.dig("first_relief", "note")
    _, refused = call_tool(token, "get_catchment", map_id: @map.id, lng: 4.9, lat: 50.34)
    assert refused
  end
end

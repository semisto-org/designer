require "test_helper"
require "test_helpers/territories_test_helper"
require "test_helpers/flood_test_helper"

class Territories::StormsControllerTest < ActionDispatch::IntegrationTest
  setup do
    team = make_team("Semisto", admin: users(:michael), members: [ users(:bob) ])
    team.grant_territory_module!
    @territory = make_small_commune(team)
    @territory.region.update!(settings: @territory.region.settings.merge("flood" => FloodTestHelper::FLOOD))
  end

  test "an editor asks for the storm, once, when the detailed model is there" do
    sign_in_as users(:bob)
    get territory_storm_path(@territory, "2021-07"), as: :json
    assert_equal [ "none", false ], response.parsed_body.values_at("status", "ready")
    post territory_storm_path(@territory, "2021-07"), as: :json
    assert_response :unprocessable_entity

    @territory.create_model!(status: "ready", built_at: Time.current)
    assert_enqueued_jobs(1, only: TerritoryStormJob) { 2.times { post territory_storm_path(@territory, "2021-07"), as: :json } }
    assert_response :accepted
    assert_equal [ "queued", true ], response.parsed_body.values_at("status", "ready")
    assert_equal users(:bob), @territory.storms.sole.requested_by
  end

  test "the planted commune is asked for once the storm itself is there" do
    @territory.create_model!(status: "ready", built_at: Time.current)
    sign_in_as users(:bob)
    post territory_storm_path(@territory, "2021-07", scenario: "planted"), as: :json
    assert_response :unprocessable_entity

    @territory.storms.create!(storm: "2021-07", status: "ready", built_at: Time.current, metadata: { "most" => 3 })
    assert_enqueued_jobs(1, only: TerritoryStormJob) { post territory_storm_path(@territory, "2021-07", scenario: "planted"), as: :json }
    assert_equal [ "ready", "queued" ], [ response.parsed_body["status"], response.parsed_body.dig("planted", "status") ]
    post territory_storm_path(@territory, "2021-07", scenario: "neighbours"), as: :json
    assert_equal %w[queued none queued], response.parsed_body.values_at("planted", "regenerated", "neighbours").pluck("status")
  end

  test "an unknown storm, an archived territory or another team: nothing" do
    @territory.create_model!(status: "ready", built_at: Time.current)
    sign_in_as users(:bob)
    post territory_storm_path(@territory, "1999-12"), as: :json
    assert_response :not_found
    @territory.archive!
    post territory_storm_path(@territory, "2021-07"), as: :json
    assert_response :forbidden
    sign_in_as users(:alice)
    post territory_storm_path(@territory, "2021-07"), as: :json
    assert_response :not_found
    assert_equal 0, TerritoryStorm.count
  end

  test "serves the water hour by hour to the team, kept for good by the browser" do
    packed = ActiveSupport::Gzip.compress("water")
    storm = @territory.storms.create!(storm: "2021-07", status: "ready", built_at: Time.current, tile_index: { "sheet/3" => [ 2, packed.bytesize ] }, metadata: { "place" => { "cols" => 1 } })
    storm.pack.attach(io: StringIO.new("--#{packed}".b), filename: "storm.pack")
    sign_in_as users(:bob)
    get territory_storm_path(@territory, "2021-07"), as: :json
    address = response.parsed_body["sheets"].sub("{sheet}", "3")
    assert_equal({ "cols" => 1 }, response.parsed_body["place"])

    get address
    assert_equal "water", ActiveSupport::Gzip.decompress(response.body)
    assert_includes response.headers["Cache-Control"], "immutable"
    get address.sub(/v=.*/, "v=old")
    assert_includes response.headers["Cache-Control"], "no-store"
    get address.sub("/3?", "/9?")
    assert_response :no_content
    sign_in_as users(:alice)
    get address
    assert_response :not_found
  end

  test "a landscape laid as a plan says where to read its drawing" do
    drawn = ActiveSupport::Gzip.compress({ type: "FeatureCollection", features: [] }.to_json)
    built = { storm: "2021-07", status: "ready", built_at: Time.current }
    @territory.storms.create!(**built, metadata: { "most" => 3 })
    storm = @territory.storms.create!(**built, scenario: "regenerated", tile_index: { "sheet/plan" => [ 2, drawn.bytesize ] },
      metadata: { "most" => 3, "works" => { "hedge_m" => 100, "visits" => [ { "kind" => "town", "lng" => 4.1, "lat" => 50.6 } ] } })
    storm.pack.attach(io: StringIO.new("--#{drawn}".b), filename: "storm.pack")
    sign_in_as users(:bob)
    get territory_storm_path(@territory, "2021-07"), as: :json
    assert_equal "town", response.parsed_body.dig("regenerated", "works", "visits", 0, "kind")

    get response.parsed_body.dig("regenerated", "drawing")
    assert_equal "application/geo+json", response.media_type
    assert_equal [], JSON.parse(ActiveSupport::Gzip.decompress(response.body))["features"]
  end

  test "a landscape compared with the storm says where to read what it changes, place by place" do
    compared = ActiveSupport::Gzip.compress("change")
    built = { storm: "2021-07", status: "ready", built_at: Time.current }
    @territory.storms.create!(**built, metadata: { "most" => 3 })
    storm = @territory.storms.create!(**built, scenario: "regenerated", tile_index: { "sheet/change" => [ 2, compared.bytesize ] }, metadata: { "most" => 2, "change" => { "freed_ha" => 1.2 } })
    storm.pack.attach(io: StringIO.new("--#{compared}".b), filename: "storm.pack")
    sign_in_as users(:bob)
    get territory_storm_path(@territory, "2021-07"), as: :json
    assert_equal 1.2, response.parsed_body.dig("regenerated", "change", "freed_ha")
    assert_not response.parsed_body.key?("changes"), "nothing to compare the storm itself with"

    get response.parsed_body.dig("regenerated", "changes")
    assert_response :success
    assert_equal "change", ActiveSupport::Gzip.decompress(response.body)
  end
end

require "test_helper"
require_relative "../../test_helpers/relief_test_helper"
require "test_helpers/synthetic_terrain_helper"
require_relative "../../test_helpers/drone_test_helper"

class Maps::ReliefControllersTest < ActionDispatch::IntegrationTest
  include ReliefTestHelper
  include SyntheticTerrainHelper
  include DroneTestHelper
  include ActiveJob::TestHelper

  setup do
    configure_relief_region
    @map = small_map
    @map.memberships.create!(user: users(:alice), role: "viewer")
  end

  test "panel overview: provider, grid preview, settings with region defaults, rainwater" do
    @map.features.create!(layer: "existing", kind: "building", name: "Maison", geometry: square(lng: 4.9001, lat: 50.3401, size: 0.0001))
    sign_in_as users(:michael)
    get map_terrain_path(@map), as: :json
    assert_response :success
    body = response.parsed_body
    assert body["available"]
    assert_equal "SPW de test", body["providerLabel"]
    assert_equal 1.0, body.dig("grid", "cellSizeM")
    assert_nil body["terrain"]
    assert_nil body["terrainGrid"]
    assert_equal 850, body.dig("settings", "annualRainfallMm")
    assert_equal %w[clay loam], body["soils"]
    rain = body["rainwater"]
    assert_equal 1, rain["buildings"]
    # ~7.1 m × 11.1 m of roof × 0.85 m × 0.8
    assert_in_delta 79, rain["roofAreaM2"], 3
    assert_in_delta rain["roofAreaM2"] * 0.85 * 0.8, rain["volumeM3"], 0.1
  end

  test "an editor launches the import, which runs in the background" do
    sign_in_as users(:michael)
    assert_enqueued_with(job: ReliefImportJob) do
      post map_terrain_path(@map), as: :json
    end
    assert_response :accepted
    assert_equal "pending", response.parsed_body.dig("terrain", "status")

    post map_terrain_path(@map), as: :json
    assert_response :conflict
    assert_equal I18n.t("relief.errors.already_running"), response.parsed_body["message"]
  end

  test "a stale import can be relaunched" do
    sign_in_as users(:michael)
    @map.create_terrain!(status: "running").update_columns(updated_at: 2.hours.ago)
    post map_terrain_path(@map), as: :json
    assert_response :accepted
  end

  test "a viewer reads the overview but cannot launch the import" do
    sign_in_as users(:alice)
    get map_terrain_path(@map), as: :json
    assert_response :success
    post map_terrain_path(@map), as: :json
    assert_response :forbidden
  end

  test "regions without elevation provider say so" do
    @map.update!(region: Region.create!(key: "netherlands", name: "Pays-Bas", country_code: "NL"))
    sign_in_as users(:michael)
    get map_terrain_path(@map), as: :json
    assert_not response.parsed_body["available"]
    post map_terrain_path(@map), as: :json
    assert_response :unprocessable_entity
    assert_equal I18n.t("relief.errors.unavailable"), response.parsed_body["message"]
  end

  test "a map without boundary cannot import" do
    @map.update_columns(boundary: nil)
    sign_in_as users(:michael)
    post map_terrain_path(@map), as: :json
    assert_response :unprocessable_entity
    assert_equal I18n.t("relief.errors.no_boundary"), response.parsed_body["message"]
  end

  test "a terrain too large is refused before queuing" do
    @map.update!(boundary: square(lng: 4.8, lat: 50.2, size: 0.4))
    sign_in_as users(:michael)
    assert_no_enqueued_jobs do
      post map_terrain_path(@map), as: :json
    end
    assert_response :unprocessable_entity
    assert_match(/trop étendu/, response.parsed_body["message"])
  end

  test "the relief, the 3D view and the water are open on the free plan, like on every plan" do
    with_billing do
      sign_in_as users(:michael)
      assert_not Entitlements.for_map(@map).analyses?
      get map_terrain_path(@map), as: :json
      assert_response :success
      patch map_water_settings_path(@map), params: { water_settings: { annual_rainfall_mm: 900 } }, as: :json
      assert_not_equal 402, response.status, "never a paid extra (the map may still be read-only by its map count)"
      get map_relief_path(@map), headers: inertia_headers
      assert_response :success
      assert_equal Entitlements.for_map(@map).as_json.keys.map(&:to_s).sort, response.parsed_body.dig("props", "mapEntitlements").keys.sort
      get map_window_path(@map)
      assert_response :success
      get keypoints_map_relief_path(@map), as: :json
      assert_not_equal 402, response.status
    end
  end

  test "the contour line through a point, for anyone who can open the map" do
    synthetic_terrain(@map, margin_m: 4) { |_dx, dy| 200 + dy * 0.1 }
    centre = @map.boundary.centroid
    sign_in_as users(:alice)
    get contour_map_relief_path(@map, lng: centre.x, lat: centre.y), as: :json
    assert_response :success
    body = response.parsed_body
    assert_equal "LineString", body.dig("geometry", "type")
    assert_in_delta 200, body["elevationM"], 0.05
    assert_in_delta 17.8, body["lengthM"], 1
    refute body["closed"]
    assert_equal "LineString", body.dig("computed", "type")

    get contour_map_relief_path(@map, lng: 4.95, lat: 50.34), as: :json
    assert_response :unprocessable_entity
    assert_equal "outside_boundary", response.parsed_body["reason"]
    get contour_map_relief_path(@map, lng: "nord"), as: :json
    assert_response :bad_request
  end

  test "the keypoints of the valleys" do
    sign_in_as users(:alice)
    get keypoints_map_relief_path(@map), as: :json
    assert_response :unprocessable_entity
    assert_equal "no_relief", response.parsed_body["reason"]

    # Too small a terrain for a valley: an empty list, not an error.
    synthetic_terrain(@map, margin_m: 4) { |_dx, dy| 200 + dy * 0.1 }
    get keypoints_map_relief_path(@map), as: :json
    assert_response :success
    assert_equal [], response.parsed_body["keypoints"]
    assert_equal 1000, response.parsed_body["minCatchmentM2"]
  end

  test "the parallels of a keyline" do
    synthetic_terrain(@map, margin_m: 4) { |_dx, dy| 200 + dy * 0.1 }
    centre = @map.boundary.centroid
    keyline = @map.features.create!(layer: "water", kind: "keyline",
      geometry: { "type" => "LineString", "coordinates" => [ [ centre.x - 0.0001, centre.y ], [ centre.x + 0.0001, centre.y ] ] })
    sign_in_as users(:alice)
    get parallels_map_relief_path(@map, feature_id: keyline.id, spacing_m: 3, above: 1, below: 2), as: :json
    assert_response :success
    assert_equal %w[above below below], response.parsed_body["lines"].map { |l| l["side"] }

    get parallels_map_relief_path(@map, feature_id: keyline.id, spacing_m: 500, above: 1, below: 1), as: :json
    assert_response :unprocessable_entity
    assert_equal "spacing", response.parsed_body["reason"]
  end

  test "what the relief says about a storm observation, with the rain of that day" do
    synthetic_terrain(@map, margin_m: 4) { |_dx, dy| 200 + dy * 0.1 }
    centre = @map.boundary.centroid
    flow = @map.features.create!(layer: "water", kind: "storm_observation", properties: { "observed_at" => "2026-02-03T14:20:00Z" },
      geometry: { "type" => "LineString", "coordinates" => [ [ centre.x, centre.y + 0.0001 ], [ centre.x, centre.y - 0.0001 ] ] })
    sign_in_as users(:alice)
    get storm_map_relief_path(@map, feature_id: flow.id), as: :json
    assert_response :success
    body = response.parsed_body
    assert body.dig("relief", "available")
    assert_equal "flows", body.dig("relief", "water")
    assert_operator body.dig("relief", "fallM"), :>, 1
    assert_equal false, body.dig("rain", "available")

    swale = @map.features.create!(layer: "water", kind: "swale",
      geometry: { "type" => "LineString", "coordinates" => [ [ centre.x - 0.0001, centre.y ], [ centre.x + 0.0001, centre.y ] ] })
    get storm_map_relief_path(@map, feature_id: swale.id), as: :json
    assert_response :unprocessable_entity
    assert_equal "not_storm", response.parsed_body["reason"]
  end

  test "the catchment of a pond or a point" do
    synthetic_terrain(@map, margin_m: 4) { |_dx, dy| 200 + dy * 0.1 }
    centre = @map.boundary.centroid
    pond = @map.features.create!(layer: "water", kind: "pond", properties: { "depth_m" => 1 },
      geometry: { "type" => "Polygon", "coordinates" => [ [ [ -1, -1 ], [ 1, -1 ], [ 1, 1 ], [ -1, 1 ], [ -1, -1 ] ].map { |x, y| [ centre.x + x * 0.00003, centre.y + y * 0.00002 ] } ] })
    sign_in_as users(:alice)
    get catchment_map_relief_path(@map, feature_id: pond.id), as: :json
    assert_response :success
    body = response.parsed_body
    assert_operator body["areaM2"], :>, 0
    assert body["beyondRelief"]
    assert_includes %w[Polygon MultiPolygon], body.dig("geometry", "type")

    get catchment_map_relief_path(@map, lng: centre.x, lat: centre.y), as: :json
    assert_response :success
    get catchment_map_relief_path(@map, lng: 4.95, lat: 50.34), as: :json
    assert_response :unprocessable_entity
    assert_equal "outside_relief", response.parsed_body["reason"]
    get catchment_map_relief_path(@map), as: :json
    assert_response :bad_request
  end

  test "where a pond overflows" do
    centre = @map.boundary.centroid
    pond = @map.features.create!(layer: "water", kind: "pond", properties: { "depth_m" => 1 },
      geometry: { "type" => "Polygon", "coordinates" => [ [ [ -1, -1 ], [ 1, -1 ], [ 1, 1 ], [ -1, 1 ], [ -1, -1 ] ].map { |x, y| [ centre.x + x * 0.00003, centre.y + y * 0.00002 ] } ] })
    sign_in_as users(:alice)
    get overflow_map_relief_path(@map, feature_id: pond.id), as: :json
    assert_response :no_content

    synthetic_terrain(@map, margin_m: 4) { |_dx, dy| 200 + dy * 0.1 }
    get overflow_map_relief_path(@map, feature_id: pond.id), as: :json
    assert_response :success
    assert_equal "low_point", response.parsed_body["outlet"]
    assert_operator response.parsed_body.dig("point", 1), :<, centre.y
  end

  test "the relief page without terrain" do
    sign_in_as users(:alice)
    get map_relief_path(@map), headers: inertia_headers
    assert_response :success
    page = response.parsed_body
    assert_equal "maps/reliefs/show", page["component"]
    assert_nil page.dig("props", "terrain")
    assert_equal "Europe/Brussels", page.dig("props", "timezone")
    assert page["props"].key?("hardinessZone")
    assert_equal [ @map.hardiness_zone ], [ page.dig("props", "hardinessZone") ], "the winters of the place, for the verdict under a plant"
    assert_in_delta 4.9001, page.dig("props", "location", 0), 0.0001
    assert_equal [], page.dig("props", "growingPlants", "plants")
  end

  test "the hand that draws on the land is offered to admins alone" do
    offered = lambda do
      get map_relief_path(@map), headers: inertia_headers
      response.parsed_body.dig("props", "strokeHand")
    end
    sign_in_as users(:michael)
    assert_equal false, offered.call

    users(:michael).update!(admin: true)
    assert_equal true, offered.call
  end

  test "the relief page names who asked an AI for each draft, by their first name, to those who edit" do
    users(:alice).update!(name: "Alice Lambert")
    attrs = { layer: "structures", kind: "bench", geometry: point(lng: 4.9001, lat: 50.3401), source: "ai" }
    draft = @map.features.create!(**attrs, status: "draft", created_by: users(:alice))
    unknown = @map.features.create!(**attrs, status: "draft")
    settled = @map.features.create!(**attrs, status: "active", created_by: users(:alice))
    add = ->(user, role) { @map.memberships.find_or_initialize_by(user:).update!(role:) }
    add.(users(:alice), "editor")
    sign_in_as users(:alice)
    get map_relief_path(@map), headers: inertia_headers
    props = response.parsed_body["props"]
    assert_equal({ draft.id.to_s => users(:alice).id }, props["draftedBy"])
    assert_not props["draftedBy"].key?(unknown.id.to_s) || props["draftedBy"].key?(settled.id.to_s)
    assert_equal "Alice", props.dig("people", users(:alice).id.to_s)
    assert props["people"].key?(@map.owner_id.to_s)
    assert_not_includes props["people"].to_json, "Lambert"

    add.(users(:alice), "viewer")
    get map_relief_path(@map), headers: inertia_headers
    assert_empty response.parsed_body["props"].slice("people", "draftedBy")
  end

  test "the relief page brings the map's ready drone views, newest first, to viewers too" do
    older = aerial_view(@map, captured_on: Date.new(2026, 9, 3), kind: "xyz", url: XYZ_URL)
    newer = aerial_view(@map, captured_on: Date.new(2027, 5, 12))
    aerial_view(@map, captured_on: Date.new(2027, 6, 1), status: "processing")
    sign_in_as users(:alice)
    get map_relief_path(@map), headers: inertia_headers
    views = response.parsed_body.dig("props", "aerialViews")
    assert_equal [ newer.id, older.id ], views.map { _1["id"] }
    assert_equal PMTILES_URL, views.first["url"]
  end

  test "the relief page brings the map's plants to grow in 3D" do
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9001, lat: 50.3401),
                          properties: { "species_id" => plant_species(:apple).id })
    sign_in_as users(:alice)
    get map_relief_path(@map), headers: inertia_headers
    plants = response.parsed_body.dig("props", "growingPlants", "plants")
    assert_equal 1, plants.size
    assert_equal "sub_canopy", plants.first["strata"]
  end

  test "the AI's drafts come to an editor's 3D as ghosts, never to a viewer's" do
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9001, lat: 50.3401), status: "draft",
                          properties: { "species_id" => plant_species(:apple).id })
    sign_in_as users(:alice)
    get map_relief_path(@map), headers: inertia_headers
    assert_equal [], response.parsed_body.dig("props", "growingPlants", "plants")

    sign_in_as users(:michael)
    get map_relief_path(@map), headers: inertia_headers
    plants = response.parsed_body.dig("props", "growingPlants", "plants")
    assert_equal [ true ], plants.map { |p| p["draft"] }
  end

  test "the relief page brings every variant, with what each one has of its own" do
    one, two = %w[Un Deux].map { @map.variants.create!(name: _1) }
    trees = [ one, two ].map.with_index do |variant, i|
      @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9001 + i * 0.0001, lat: 50.3401), variant:,
                            properties: { "species_id" => plant_species(:apple).id, "planned" => true })
    end
    @map.features.create!(layer: "structures", kind: "bench", geometry: point(lng: 4.9004, lat: 50.3401), status: "rejected", variant: two)
    sign_in_as users(:alice)
    get map_relief_path(@map), headers: inertia_headers
    props = response.parsed_body["props"]
    assert_equal [ [ "Un", true ], [ "Deux", false ] ], props["variants"].map { _1.values_at("name", "retained") }
    assert_equal trees.to_h { [ _1.id, _1.variant_id ] },
                 props["features"].select { _1.dig("properties", "kind") == "plant" }.to_h { [ _1.dig("properties", "id"), _1.dig("properties", "variant_id") ] }
    assert_equal trees.map(&:id).sort, props.dig("growingPlants", "plants").pluck("id").sort
    assert(props["features"].none? { _1.dig("properties", "status") == "rejected" })
  end

  test "the relief page and its files once imported" do
    stub_spw
    terrain = @map.create_terrain!
    Relief::TerrainImport.new(terrain, provider: instant_provider).call
    sign_in_as users(:alice)

    get map_relief_path(@map), headers: inertia_headers
    props = response.parsed_body["props"]
    grid = props["terrain"]
    assert_equal terrain.reload.cols, grid["cols"]
    assert_equal 1.0, grid["cellSizeM"]
    assert_equal 0.01, grid["zUnit"]
    assert grid["landcover"]
    assert_equal 202, grid.dig("surface", "zMin").round
    assert_match %r{/maps/#{@map.id}/relief/files/grid\?v=}, grid.dig("files", "grid")
    assert_equal "Petit jardin", props.dig("map", "name")
    assert_equal grid.dig("files", "grid"), props.dig("overview", "terrainGrid", "files", "grid")
    assert_equal "ready", props.dig("overview", "terrain", "status")

    get grid.dig("files", "grid")
    assert_response :success
    assert_equal "application/octet-stream", response.media_type
    assert_equal terrain.cols * terrain.rows * 2, response.body.bytesize
    assert_match(/immutable/, response.headers["Cache-Control"])

    get grid.dig("files", "texture")
    assert_equal "image/jpeg", response.media_type

    get file_map_relief_path(@map, "grid")
    assert_response :success
  end

  test "the building footprints over the terrain, from OpenStreetMap" do
    stub_spw
    Relief::TerrainImport.new(@map.create_terrain!, provider: instant_provider).call
    overpass = stub_request(:get, %r{\Ahttps://overpass-api\.de/api/interpreter}).to_return(status: 200, body: {
      elements: [ { type: "way", id: 7, tags: { building: "house", "building:levels": "2" },
                    geometry: [ [ 4.9, 50.34 ], [ 4.9001, 50.34 ], [ 4.9001, 50.3401 ], [ 4.9, 50.34 ] ].map { |x, y| { lon: x, lat: y } } } ]
    }.to_json)
    sign_in_as users(:alice)

    get map_relief_path(@map), headers: inertia_headers
    url = response.parsed_body.dig("props", "buildingsUrl")
    assert_match %r{/maps/#{@map.id}/relief/buildings\?v=}, url

    get url
    assert_response :success
    assert_requested overpass
    body = response.parsed_body
    assert body["available"]
    assert_match(/OpenStreetMap/, body["attribution"])
    assert_equal [ "w7" ], body["buildings"].map { |b| b["id"] }
    assert_equal 2, body.dig("buildings", 0, "levels")

    stub_request(:get, %r{overpass}).to_return(status: 500)
    get url
    assert_response :success
    assert_not response.parsed_body["available"]
    assert response.parsed_body["retry"], "a busy OpenStreetMap: the page asks again"
    assert_empty response.parsed_body["buildings"]
  end

  test "the roads over the terrain, with their measured edges where the region has them" do
    stub_spw
    Relief::TerrainImport.new(@map.create_terrain!, provider: instant_provider).call
    layer = "https://geoservices.wallonie.be/arcgis/rest/services/PICC/MapServer/20"
    @map.region.update!(settings: @map.region.settings.merge("roads" => { "edges" => { "url" => layer, "attribution" => "SPW, PICC" } }))
    stub_request(:get, %r{overpass}).to_return(status: 200, body: {
      elements: [ { type: "way", id: 9, tags: { highway: "tertiary" }, nodes: [ 1, 2 ], geometry: [ { lon: 4.9, lat: 50.34 }, { lon: 4.901, lat: 50.34 } ] } ]
    }.to_json)
    edges = stub_request(:get, %r{PICC/MapServer/20/query}).to_return(status: 200, body: { features: [ { geometry: { paths: [ [ [ 4.9, 50.34 ], [ 4.901, 50.34 ] ] ] } } ] }.to_json)
    sign_in_as users(:alice)

    get map_relief_path(@map), headers: inertia_headers
    url = response.parsed_body.dig("props", "roadsUrl")
    assert_match %r{/maps/#{@map.id}/relief/roads\?v=}, url
    get url
    assert_response :success
    body = response.parsed_body
    assert_equal [ [ "w9", "tertiary", [ 1, 2 ] ] ], body["roads"].map { |r| r.values_at("id", "kind", "nodes") }
    assert_equal 1, body["edges"].size
    assert_equal [ Providers::Roads::ATTRIBUTION, "SPW, PICC" ], body["attribution"]

    # The edges missing, the roads still come; OpenStreetMap busy, the page asks again.
    remove_request_stub(edges)
    stub_request(:get, %r{PICC/MapServer/20/query}).to_return(status: 503)
    get url
    assert_equal [ true, 1, [] ], response.parsed_body.values_at("available", "roads", "edges").then { |a, r, e| [ a, r.size, e ] }
    stub_request(:get, %r{overpass}).to_return(status: 429)
    get url
    assert_response :success
    assert_equal [ false, true ], response.parsed_body.values_at("available", "retry")
  end

  test "where the region publishes its buildings in 3D, they come along with the footprints" do
    stub_spw
    Relief::TerrainImport.new(@map.create_terrain!, provider: instant_provider).call
    stub_request(:get, %r{\Ahttps://overpass-api\.de/api/interpreter}).to_return(status: 200, body: { elements: [] }.to_json)
    region = @map.region
    region.update!(settings: region.settings.merge("buildings_3d" => { "provider" => "urbis", "attribution" => "© UrbIS" }))
    feed = stub_request(:get, Providers::UrbisBuildings3d::DEFAULT_FEED).to_return(status: 200, body: "<feed></feed>")
    sign_in_as users(:alice)

    get buildings_map_relief_path(@map)
    assert_response :success
    assert_requested feed
    assert_nil response.parsed_body["models"], "a feed without tiles: no model, the footprints stand"
    assert response.parsed_body["available"]

    stub_request(:get, Providers::UrbisBuildings3d::DEFAULT_FEED).to_return(status: 200, body: %(<a href="https://urbisdownload.datastore.brussels/x/SHP/UrbISBuildings3D_31370_SHP_100100_20261003.zip">))
    get buildings_map_relief_path(@map)
    assert_equal({ "attribution" => "© UrbIS", "buildings" => [] }, response.parsed_body["models"], "outside the model's tiles: none")
  end

  test "no building footprints before the terrain is imported" do
    sign_in_as users(:alice)
    get buildings_map_relief_path(@map)
    assert_response :not_found
  end

  test "files are private to the map's members" do
    sign_in_as users(:bob)
    get file_map_relief_path(@map, "grid")
    assert_response :not_found
    get map_terrain_path(@map), as: :json
    assert_response :not_found
  end

  test "water settings: editors save them, invalid values are refused" do
    sign_in_as users(:michael)
    patch map_water_settings_path(@map), params: { water_settings: { annual_rainfall_mm: 1100, soil: "clay", roof_coefficient: "" } }, as: :json
    assert_response :success
    assert_equal 1100, response.parsed_body.dig("settings", "annualRainfallMm")
    assert_equal "clay", response.parsed_body.dig("settings", "soil")
    assert_equal 0.8, response.parsed_body.dig("settings", "roofCoefficient")
    assert_equal({ "annual_rainfall_mm" => 1100.0, "soil" => "clay" }, @map.reload.water_settings)

    patch map_water_settings_path(@map), params: { water_settings: { annual_rainfall_mm: 20_000 } }, as: :json
    assert_response :unprocessable_entity
    assert_match(/\APluie annuelle \(mm\) : la valeur/, response.parsed_body["message"])

    patch map_water_settings_path(@map), params: { water_settings: { soil: "lava" } }, as: :json
    assert_response :unprocessable_entity

    sign_in_as users(:alice)
    patch map_water_settings_path(@map), params: { water_settings: { annual_rainfall_mm: 900 } }, as: :json
    assert_response :forbidden
  end

  private
    def with_billing
      previous = ENV["STRIPE_SECRET_KEY"]
      ENV["STRIPE_SECRET_KEY"] = "sk_test_relief"
      yield
    ensure
      ENV["STRIPE_SECRET_KEY"] = previous
    end
end

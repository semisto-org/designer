require "test_helper"
require_relative "../../test_helpers/relief_test_helper"
require_relative "../../test_helpers/drone_test_helper"

class PublicMaps::ReliefsControllerTest < ActionDispatch::IntegrationTest
  include ReliefTestHelper
  include DroneTestHelper

  setup do
    configure_relief_region
    @map = small_map
    @map.features.create!(layer: "plants", kind: "plant", name: "Le pommier de Lily", geometry: point(lng: 4.9001, lat: 50.3401),
                          properties: { "species_id" => plant_species(:apple).id, "number" => 7, "planted_on" => "2020-03-01" })
    @map.features.create!(layer: "water", kind: "pond", name: "Mare", geometry: square(lng: 4.9002, lat: 50.3402, size: 0.00005),
                          properties: { "depth_m" => 1.4, "secret" => "x" })
  end

  def publish(**options) = MapPublication.publish!(@map, by: users(:michael), **options)

  def import_terrain
    stub_spw
    Relief::TerrainImport.new(@map.create_terrain!, provider: instant_provider).call
  end

  test "no 3D on a public map before the terrain's relief is imported" do
    publication = publish
    get public_map_path(publication.token), headers: inertia_headers
    assert_nil response.parsed_body.dig("props", "reliefPath")
    get public_map_relief_path(publication.token)
    assert_response :not_found
  end

  test "the drone view lies on the public 3D only when the owner shows it" do
    import_terrain
    aerial_view(@map)
    publication = publish
    get public_map_relief_path(publication.token), headers: inertia_headers
    assert_nil response.parsed_body.dig("props", "aerialView")

    publication = publish(options: { "show_aerial_view" => true })
    get public_map_relief_path(publication.token), headers: inertia_headers
    assert_equal PMTILES_URL, response.parsed_body.dig("props", "aerialView", "url")
  end

  test "without an account: the 3D page, its files and buildings, from the snapshot" do
    import_terrain
    publication = publish
    get public_map_path(publication.token), headers: inertia_headers
    assert_equal "/p/#{publication.token}/3d", response.parsed_body.dig("props", "reliefPath")

    get public_map_relief_path(publication.token), headers: inertia_headers
    assert_response :success
    body = response.parsed_body
    assert_equal "public_maps/relief", body["component"]
    props = body["props"]
    assert_nil props["currentUser"]
    assert_match(/noindex/, response.headers["X-Robots-Tag"])
    pond = props["features"].find { |f| f.dig("properties", "kind") == "pond" }
    assert_equal 1.4, pond.dig("properties", "depth_m"), "the 3D digs the pond to its depth"
    assert_nil pond.dig("properties", "secret")
    plant = props.dig("growingPlants", "plants", 0)
    assert_equal 7, plant["number"].to_i
    assert_nil plant["ownName"]
    assert_empty props.dig("soilModel", "measurements")

    grid_url = props.dig("terrain", "files", "grid")
    assert_match %r{\A/p/#{publication.token}/3d/files/grid\?v=}, grid_url
    get grid_url
    assert_response :success
    assert_equal "application/octet-stream", response.media_type

    stub_request(:get, %r{overpass}).to_return(status: 200, body: { elements: [] }.to_json)
    get props["buildingsUrl"]
    assert_response :success
    get props["roadsUrl"]
    assert_response :success
    assert_empty response.parsed_body["roads"]
  end

  test "several variants published: the 3D has them all, opening on the one the plan showed" do
    import_terrain
    kept = @map.variants.create!(name: "Verger productif")
    forest = @map.variants.create!(name: "Jardin-forêt")
    @map.features.create!(layer: "plants", kind: "plant", name: "Poirier", geometry: point(lng: 4.9003, lat: 50.3403), variant: kept,
                          properties: { "species_id" => plant_species(:apple).id })
    @map.features.create!(layer: "plants", kind: "plant", name: "Châtaignier", geometry: point(lng: 4.9004, lat: 50.3404), variant: forest,
                          properties: { "species_id" => plant_species(:apple).id })
    publication = publish(options: { "feature_layers" => MapFeature::LAYERS - %w[networks], "show_planned" => true, "variant_ids" => [ forest.id, kept.id ] })

    get public_map_relief_path(publication.token), headers: inertia_headers
    props = response.parsed_body["props"]
    assert_equal [ "Jardin-forêt", "Verger productif" ], props["variants"].map { _1["name"] }
    assert_equal forest.id, props["variantId"]
    variants = props["features"].filter_map { _1.dig("properties", "variant_id") }.sort
    assert_equal [ kept.id, forest.id ].sort, variants
    assert_equal 3, props.dig("growingPlants", "plants").size, "the plants of every variant, the page shows one at a time"

    get public_map_relief_path(publication.token, variante: kept.id), headers: inertia_headers
    assert_equal kept.id, response.parsed_body.dig("props", "variantId")
    get public_map_relief_path(publication.token, variante: 999_999), headers: inertia_headers
    assert_equal forest.id, response.parsed_body.dig("props", "variantId"), "an unknown one falls back to the first"
    assert_equal false, response.parsed_body.dig("props", "existing")

    get public_map_relief_path(publication.token, variante: "existant"), headers: inertia_headers
    assert_equal true, response.parsed_body.dig("props", "existing"), "the plan showed the land today: the 3D opens on it"
  end

  test "an unpublished map has no 3D either" do
    import_terrain
    publication = publish
    publication.unpublish!
    get public_map_relief_path(publication.token)
    assert_response :gone
    get public_map_relief_file_path(publication.token, "grid")
    assert_response :gone
  end
end

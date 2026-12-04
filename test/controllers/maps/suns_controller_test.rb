require "test_helper"
require_relative "../../test_helpers/sun_test_helper"

class Maps::SunsControllerTest < ActionDispatch::IntegrationTest
  include SunTestHelper

  setup { @map = maps(:ahinvaux) }

  test "requires sign in and a role on the map" do
    get map_sun_path(@map), as: :json
    assert_response :unauthorized unless response.redirect?
    sign_in_as users(:bob)
    get map_sun_path(@map), as: :json
    assert_response :not_found
  end

  test "viewers read the sun report" do
    stub_pvgis
    sign_in_as users(:alice)
    get map_sun_path(@map), as: :json
    assert_response :success
    json = response.parsed_body
    assert json["horizon"]["available"]
    assert_equal 12, json["months"].size
    assert_equal 3, json["paths"].size
  end

  test "PVGIS down: still answers, with the sun paths" do
    stub_request(:get, /jrc\.ec\.europa\.eu/).to_timeout
    sign_in_as users(:michael)
    get map_sun_path(@map), as: :json
    assert_response :success
    assert_equal "upstream_error", response.parsed_body["horizon"]["reason"]
    assert_equal 3, response.parsed_body["paths"].size
  end

  test "a plant's own sun, for its sheet; nil for something else" do
    stub_pvgis
    apple = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9075, lat: 50.341),
                                  properties: { "species_id" => plant_species(:apple).id })
    sign_in_as users(:alice)
    get plant_map_sun_path(@map, feature_id: apple.id), as: :json
    assert_response :success
    sun = response.parsed_body["sun"]
    assert_equal "terrain", sun["horizon"]
    assert_equal "today", sun["atYears"].first["key"]
    assert sun["atYears"].first["seasonHoursPerDay"].positive?
    assert_includes %w[full_sun half_shade shade], sun["light"]

    note = @map.features.create!(layer: "notes", kind: "note", geometry: point(lng: 4.9076, lat: 50.341))
    get plant_map_sun_path(@map, feature_id: note.id), as: :json
    assert_nil response.parsed_body["sun"]
  end
end

require "test_helper"
require_relative "../../support/map_data_test_helper"

class Maps::OutlinesControllerTest < ActionDispatch::IntegrationTest
  include MapDataTestHelper

  SQUARE = { type: "Polygon", coordinates: [ [ [ 4.9, 50.34 ], [ 4.901, 50.34 ], [ 4.901, 50.341 ], [ 4.9, 50.341 ], [ 4.9, 50.34 ] ] ] }.freeze

  setup do
    seed_wallonia_layers
    @map = maps(:ahinvaux)
    @map.update!(boundary: nil, parcels: [])
  end

  def admin!(user) = users(user).update!(admin: true)
  def draw(boundary, was: "none") = patch(map_outline_path(@map), params: { outline: { boundary:, parcels: [], was: } }, as: :json)

  test "for anyone but an admin it does not exist" do
    sign_in_as users(:michael)
    draw(SQUARE)
    assert_response :not_found
    post parcel_map_outline_path(@map), params: { lng: 4.9055, lat: 50.3405, was: "none" }, as: :json
    assert_response :not_found
    assert_nil @map.reload.boundary
  end

  test "an admin who only reads the map writes nothing; a stranger finds nothing" do
    admin!(:alice)
    @map.memberships.where(user: users(:alice)).destroy_all
    @map.memberships.create!(user: users(:alice), role: "viewer")
    sign_in_as users(:alice)
    draw(SQUARE)
    assert_response :forbidden

    @map.memberships.where(user: users(:bob)).destroy_all
    admin!(:bob)
    sign_in_as users(:bob)
    draw(SQUARE)
    assert_response :not_found
    assert_nil @map.reload.boundary
  end

  test "drawn, then taken back; a clash answers with the outline as it is now" do
    admin!(:michael)
    sign_in_as users(:michael)
    draw(SQUARE)
    assert_response :success
    first = response.parsed_body
    assert_in_delta 7_915, first.dig("map", "areaM2"), 100
    assert_not_equal "none", first["seal"]

    draw(nil, was: "none")
    assert_response :conflict
    assert_equal I18n.t("relief_start.errors.clash"), response.parsed_body["message"]
    assert_equal first["seal"], response.parsed_body["seal"]

    draw(nil, was: first["seal"])
    assert_response :success
    assert_nil response.parsed_body.dig("map", "boundary")
    get map_outline_path(@map), as: :json
    assert_equal "none", response.parsed_body["seal"]

    draw({ type: "Point", coordinates: [ 4, 50 ] })
    assert_response :unprocessable_entity
  end

  test "a spot of the public domain has no parcel: said, with the other way to go" do
    admin!(:michael)
    sign_in_as users(:michael)
    stub_identify("PLAN_REGLEMENT/CADMAP_PARCELLES", "identify_empty.json")
    post parcel_map_outline_path(@map), params: { lng: 4.9055, lat: 50.3405, was: "none" }, as: :json
    assert_response :unprocessable_entity
    assert_equal I18n.t("relief_start.errors.no_parcel"), response.parsed_body["message"]
    assert_includes response.parsed_body["message"], I18n.t("relief_start.outline.around")
  end

  test "a parcel touched comes with the outline it makes" do
    admin!(:michael)
    sign_in_as users(:michael)
    stub_identify("PLAN_REGLEMENT/CADMAP_PARCELLES", "identify_cadastre.json")
    post parcel_map_outline_path(@map), params: { lng: 4.9055, lat: 50.3405, was: "none" }, as: :json
    assert_response :success
    body = response.parsed_body
    assert body["added"]
    assert_equal "92142B0247/00X009", body.dig("parcel", "capakey")
    assert_equal [ "92142B0247/00X009" ], body.dig("map", "parcels")

    post parcel_map_outline_path(@map), params: { lng: "x", lat: 50.3405, was: body["seal"] }, as: :json
    assert_response :unprocessable_entity
  end
end

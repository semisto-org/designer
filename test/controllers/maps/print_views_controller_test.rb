require "test_helper"

class Maps::PrintViewsControllerTest < ActionDispatch::IntegrationTest
  ZONE = { "type" => "Polygon", "coordinates" => [ [ [ 4.906, 50.341 ], [ 4.9062, 50.341 ], [ 4.9062, 50.3412 ], [ 4.906, 50.341 ] ] ] }.freeze

  setup do
    @map = maps(:ahinvaux)
  end

  test "an editor adds a view of the set, narrowed to a zone, with its own scale and paper" do
    sign_in_as users(:michael)
    zone = @map.features.create!(layer: "drawings", kind: "zone", name: "A1", geometry: ZONE)
    post map_print_views_path(@map), params: { print_view: { title: "Massif A1", scale: 50, paper: "A3", orientation: "portrait", center: [ 4.9061, 50.3411 ], zone_id: zone.id } }, as: :json
    assert_response :created
    view = response.parsed_body["views"].sole
    assert_equal [ "Massif A1", 50, "A3", "portrait", [ 4.9061, 50.3411 ], zone.id, "A1" ], view.values_at("title", "scale", "paper", "orientation", "center", "zoneId", "zoneName")
    assert response.parsed_body.dig("signature", "headingColor").present?
  end

  test "a zone from another map, or a scale out of reach, is refused" do
    sign_in_as users(:michael)
    post map_print_views_path(@map), params: { print_view: { title: "Trop près", scale: 1, paper: "A3", orientation: "portrait", center: [ 4.9, 50.3 ] } }, as: :json
    assert_response :unprocessable_entity
    other = Map.create!(name: "Ailleurs", owner: users(:michael), stage: Map::STAGES.first)
    elsewhere = other.features.create!(layer: "drawings", kind: "zone", name: "B", geometry: ZONE)
    post map_print_views_path(@map), params: { print_view: { title: "Vue", scale: 100, paper: "A4", orientation: "landscape", center: [ 4.9, 50.3 ], zone_id: elsewhere.id } }, as: :json
    assert_response :created
    assert_nil response.parsed_body["views"].sole["zoneId"]
  end

  test "views move, and the others follow" do
    sign_in_as users(:michael)
    a, b, c = %w[A B C].map { @map.print_views.create!(title: _1, scale: 100, paper: "A4", orientation: "landscape", longitude: 4.9, latitude: 50.3) }
    patch map_print_view_path(@map, c), params: { print_view: { position: 0 } }, as: :json
    assert_response :success
    assert_equal %w[C A B], response.parsed_body["views"].map { _1["title"] }
    delete map_print_view_path(@map, a), as: :json
    assert_equal %w[C B], response.parsed_body["views"].map { _1["title"] }
    assert_equal [ c.id, b.id ], @map.print_views.reload.map(&:id)
  end

  test "a reader sees the views and prints them, but does not change them" do
    @map.print_views.create!(title: "Ensemble", scale: 200, paper: "A3", orientation: "landscape", longitude: 4.9, latitude: 50.3)
    sign_in_as users(:alice)
    get map_print_views_path(@map), as: :json
    assert_response :success
    assert_equal [ "Ensemble" ], response.parsed_body["views"].map { _1["title"] }
    post map_print_views_path(@map), params: { print_view: { title: "Moi", scale: 100, paper: "A4", orientation: "landscape", center: [ 4.9, 50.3 ] } }, as: :json
    assert_response :forbidden
    assert_equal 1, @map.print_views.count
  end

  test "a deleted zone leaves its view on the whole map" do
    zone = @map.features.create!(layer: "drawings", kind: "zone", name: "A1", geometry: ZONE)
    view = @map.print_views.create!(title: "A1", scale: 50, paper: "A3", orientation: "portrait", longitude: 4.9, latitude: 50.3, zone:)
    zone.delete
    assert_nil view.reload.zone_feature_id
  end
end

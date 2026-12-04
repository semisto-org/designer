require "test_helper"

class Maps::SketchLayersControllerTest < ActionDispatch::IntegrationTest
  setup { @map = maps(:ahinvaux) }

  test "someone outside the map gets nothing" do
    @map.sketch_layers.create!(name: "Esquisse")
    sign_in_as users(:bob)
    get map_sketch_layers_path(@map), as: :json
    assert_response :not_found
  end

  test "a viewer sees the sheets but changes nothing" do
    layer = @map.sketch_layers.create!(name: "Esquisse")
    sign_in_as users(:alice)
    get map_sketch_layers_path(@map), as: :json
    assert_response :success
    assert_equal [ "Esquisse" ], response.parsed_body["sketchLayers"].pluck("name")

    patch map_sketch_layer_path(@map, layer), params: { sketch_layer: { name: "Autre" } }, as: :json
    assert_response :forbidden
    post map_sketch_layers_path(@map), params: { sketch_layer: { name: "x" } }, as: :json
    assert_response :forbidden
  end

  test "an editor creates, renames, fades and removes a sheet with its ink" do
    sign_in_as users(:michael)
    post map_sketch_layers_path(@map), params: { sketch_layer: { name: "Bulles d'Eric" } }, as: :json
    assert_response :created
    body = response.parsed_body
    id = body.dig("sketchLayer", "id")
    assert_equal "Bulles d'Eric", body.dig("sketchLayer", "name")
    assert_equal 0, body.dig("sketchLayer", "sketches")
    assert_equal users(:michael).id, SketchLayer.find(id).created_by_id

    patch map_sketch_layer_path(@map, id), params: { sketch_layer: { name: "Bulles", opacity: 0.5 } }, as: :json
    assert_response :success
    assert_equal [ "Bulles", 0.5 ], response.parsed_body["sketchLayer"].values_at("name", "opacity")

    @map.features.create!(layer: "notes", kind: "sketch", geometry: { type: "LineString", coordinates: [ [ 4.87, 50.33 ], [ 4.871, 50.331 ] ] },
                          properties: { "sketch_layer_id" => id, "strokes" => [ { "b" => "wash", "w" => 0.2 } ] })
    get map_sketch_layers_path(@map), as: :json
    assert_equal 1, response.parsed_body["sketchLayers"].sole["sketches"]

    assert_difference -> { @map.features.where(kind: "sketch").count }, -1 do
      delete map_sketch_layer_path(@map, id), as: :json
    end
    assert_response :success
    assert_empty response.parsed_body["sketchLayers"]
  end

  test "a nameless sheet is refused in French" do
    sign_in_as users(:michael)
    post map_sketch_layers_path(@map), params: { sketch_layer: { name: " " } }, as: :json
    assert_response :unprocessable_entity
    assert_match "Nom", response.parsed_body["message"]
  end
end

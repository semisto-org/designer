require "test_helper"
require_relative "../test_helpers/mcp_test_helper"

# get_map names the sheets of freehand ink; list_features gives each sketch
# its lines and how they were drawn, without the pen's pressure.
class McpSketchLayersTest < ActionDispatch::IntegrationTest
  include McpTestHelper

  test "an AI reads the sheets of ink and the strokes of a sketch" do
    map = maps(:ahinvaux)
    layer = map.sketch_layers.create!(name: "Idées de Julie")
    feature = map.features.create!(layer: "notes", kind: "sketch",
      geometry: { type: "MultiLineString", coordinates: [ [ [ 4.87, 50.33 ], [ 4.871, 50.331 ] ], [ [ 4.872, 50.33 ], [ 4.873, 50.332 ] ] ] },
      properties: { "sketch_layer_id" => layer.id, "strokes" => [ { "b" => "pencil", "w" => 0.04, "p" => [ 30, 70 ] }, { "b" => "wash", "w" => 0.3 } ] })

    data, error = call_tool(personal_token(users(:michael)), "get_map", { map_id: map.id })
    refute error, data
    assert_equal [ { "id" => layer.id, "name" => "Idées de Julie", "sketches" => 1, "opacity" => 1.0 } ], data.dig("sketch_layers", "list")
    assert_match "propose_features", data.dig("sketch_layers", "note")

    data, error = call_tool(personal_token(users(:michael)), "list_features", { map_id: map.id, layer: "notes" })
    refute error, data
    found = data["features"].find { |f| f["id"] == feature.id }
    assert_equal [ { "brush" => "pencil", "width_m" => 0.04 }, { "brush" => "wash", "width_m" => 0.3 } ], found.dig("properties", "ink")
    refute found["properties"].key?("strokes")
    assert_equal layer.id, found.dig("properties", "sketch_layer_id")
  end
end

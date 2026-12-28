require "test_helper"

class TerrainTilesControllerTest < ActionDispatch::IntegrationTest
  URL = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/12/2110/1380.png".freeze

  setup { Rails.cache.clear }

  test "is for signed-in people only" do
    get terrain_tile_path(z: 12, x: 2110, y: 1380)
    assert_redirected_to new_session_path
  end

  test "serves a tile the browser keeps" do
    png = file_fixture("providers/tile.png").binread
    stub_request(:get, URL).to_return(status: 200, body: png, headers: { "Content-Type" => "image/png" })
    sign_in_as users(:bob)
    get terrain_tile_path(z: 12, x: 2110, y: 1380)
    assert_response :success
    assert_equal "image/png", response.media_type
    assert_match "private", response.headers["Cache-Control"]
  end

  test "404 out of range, 502 when the service is down" do
    sign_in_as users(:bob)
    get terrain_tile_path(z: 15, x: 1, y: 1)
    assert_response :not_found
    stub_request(:get, URL).to_return(status: 503)
    get terrain_tile_path(z: 12, x: 2110, y: 1380)
    assert_response :bad_gateway
  end
end

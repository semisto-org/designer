require "test_helper"
require_relative "../test_helpers/canopy_test_helper"

class CanopyTilesControllerTest < ActionDispatch::IntegrationTest
  include CanopyTestHelper

  # Zoom 12, in the file of Braine-le-Comte (1202023011).
  TILE = { z: 12, x: 2095, y: 1373 }.freeze

  setup do
    Rails.cache.clear
    @url = Providers::CanopyHeight.build({}).file_url(Providers::CanopyHeight.quadkey(TILE[:x] / 4, TILE[:y] / 4))
  end

  test "is for signed-in people only" do
    get canopy_tile_path(**TILE)
    assert_redirected_to new_session_path
  end

  test "serves the heights as a grey picture the browser keeps" do
    stub_ranged(@url, canopy_pyramid(2048, [ TILE[:x] % 4, TILE[:y] % 4 ] => 18))
    sign_in_as users(:bob)
    get canopy_tile_path(**TILE)
    assert_response :success
    assert_equal "image/png", response.media_type
    assert_match "private", response.headers["Cache-Control"]
    assert_equal [ 512, 512, 8, 0 ], response.body.b.byteslice(16, 10).unpack("NNCC")
  end

  test "204 where nothing is mapped, 404 out of range, 502 when the service is down" do
    sign_in_as users(:bob)
    get canopy_tile_path(z: 9, x: 1, y: 1)
    assert_response :not_found
    stub_request(:get, @url).to_return(status: 503)
    get canopy_tile_path(**TILE)
    assert_response :bad_gateway
    stub_request(:get, @url).to_return(status: 404)
    get canopy_tile_path(**TILE)
    assert_response :no_content
  end
end

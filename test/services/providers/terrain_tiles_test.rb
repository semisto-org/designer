require "test_helper"

class Providers::TerrainTilesTest < ActiveSupport::TestCase
  URL = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/12/2110/1380.png".freeze

  setup do
    Rails.cache.clear
    @png = file_fixture("providers/tile.png").binread
  end

  test "relays a terrarium tile" do
    stub_request(:get, URL).to_return(status: 200, body: @png, headers: { "Content-Type" => "image/png" })
    tile = Providers::TerrainTiles.build({}).fetch(12, 2110, 1380)
    assert_equal @png, tile.body
    assert_equal "image/png", tile.content_type
  end

  test "refuses tiles that do not exist or are too fine, without asking upstream" do
    tiles = Providers::TerrainTiles.build({})
    [ [ 15, 0, 0 ], [ 2, 9, 0 ] ].each { |z, x, y| assert_raises(Providers::TerrainTiles::OutOfRange) { tiles.fetch(z, x, y) } }
  end

  test "an answer that is no picture counts as unavailable" do
    stub_request(:get, URL).to_return(status: 200, body: "<Error/>")
    assert_raises(Providers::GeoHttp::Unavailable) { Providers::TerrainTiles.build({}).fetch(12, 2110, 1380) }
  end

  test "can be switched off, and never leaves the allowed hosts" do
    assert_not Providers::TerrainTiles.build({ "TERRAIN_TILES_PROVIDER" => "none" }).available?
    elsewhere = Providers::TerrainTiles.build({ "TERRAIN_TILES_URL" => "https://example.org/{z}/{x}/{y}.png" })
    assert_raises(Providers::GeoHttp::Forbidden) { elsewhere.fetch(1, 0, 0) }
  end
end

require "test_helper"

class Maquette::GroundTilesTest < ActiveSupport::TestCase
  # The commune fills the west of the frame, up to where the survey stops.
  test "the land is carried on past the survey's edge, under the fade" do
    west, south = 640_000, 640_000
    frame = Maquette::Frame.new([ west, south, west + 1200, south + 1200 ], srid: 3812)
    Dir.mktmpdir do |directory|
      grid = Maquette::HeightGrid.create(File.join(directory, "terrain.raw"), frame)
      grid.write((Vips::Image.black(600, 1200) + 100).cast(:float), 0, 0)
      ring = [ [ 0, 0 ], [ 0, 1200 ], [ 600, 1200 ], [ 600, 0 ], [ 0, 0 ] ].map { |x, y| mercator(frame, west + x, south + y) }
      boundary = { type: "FeatureCollection", crs: { type: "name", properties: { name: "EPSG:3857" } },
                   features: [ { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ ring ] } } ] }
      tiles = Maquette::GroundTiles.new(grid, boundary, directory).each.with_object({}) { |(z, x, y, bytes), all| all[[ z, x, y ]] = bytes }

      [ 15, 14, 13 ].each do |zoom|
        inside, edge, fading, far = [ 300, 597, 680, 1150 ].map { |x| relief(tiles, frame, zoom, west + x, south + 600) }
        assert_in_delta 100, inside[0], 0.1
        assert_equal 15, inside[1]
        # Neither the pixel on the edge nor the land after it sinks.
        assert_in_delta 100, edge[0], 0.1
        assert_in_delta 100, fading[0], 0.1
        assert_includes 1..15, fading[1]
        assert_equal 0, far&.last.to_i
      end
    end
  end

  private
    def mercator(frame, x, y)
      u, v = frame.world(x, y)
      [ (u - 0.5) * Maquette::Frame::WORLD, (0.5 - v) * Maquette::Frame::WORLD ]
    end

    # The height at a place and how much it counts (0 to 15).
    def relief(tiles, frame, zoom, x, y)
      column, row = frame.world(x, y).map { |share| share * (2**zoom) }
      bytes = tiles[[ zoom, column.floor, row.floor ]] or return
      red, green, blue = Vips::Image.new_from_buffer(bytes, "").getpoint((column % 1 * 512).floor, (row % 1 * 512).floor)
      [ (red * 256) + green + ((blue.to_i / 16) / 16.0) - 32_768, blue.to_i % 16 ]
    end
end

require "test_helper"

# The land and its streams (native/flood/channels.c), on a slope that goes
# down to the west with a strip of another country across it, not surveyed.
class Flood::ChannelsTest < ActiveSupport::TestCase
  SIDE = 1_200
  COLS = SIDE / 10
  STRIP = 400...600

  setup { @directory = Dir.mktmpdir }
  teardown { FileUtils.rm_rf(@directory) }

  test "a stream whose map stops at a border runs on where it comes back" do
    lay [ 3, [ 1_199, 600 ], [ STRIP.end - 5, 600 ] ], [ 3, [ STRIP.begin + 5, 640 ], [ 0, 640 ] ]
    way = way_down(119, 60)
    assert_equal [ 60, 60 ], way.find { |column, _| column <= 60 }
    assert_includes way, [ 39, 56 ], "the other side, lower"
    assert_equal [ 0, 56 ], way.last
  end

  test "two streams that both come from over there are not joined" do
    lay [ 3, [ STRIP.begin + 5, 640 ], [ 0, 640 ] ], [ 3, [ STRIP.begin + 5, 300 ], [ 0, 300 ] ]
    assert_equal [ [ 0, 56 ], [ 0, 90 ] ], [ way_down(39, 56).last, way_down(39, 90).last ]
    assert_empty links.select { |a, b| (a[1] - b[1]).abs > 2 }
  end

  test "a ditch beside a stream leads to it, and does not drain its land" do
    # It meets the stream, and its other end stops at the border.
    lay [ 3, [ 1_199, 600 ], [ STRIP.end - 5, 600 ] ], [ 3, [ STRIP.begin + 5, 600 ], [ 0, 600 ] ], [ 1, [ 900, 600 ], [ 860, 640 ], [ STRIP.end - 5, 640 ] ]
    assert_equal [ 0, 60 ], way_down(119, 60).last, "not out by the ditch"
    ditch = way_down(60, 56)
    assert_includes ditch, [ 80, 56 ]
    assert_equal [ 0, 60 ], ditch.last
    river, ditch = [ [ 70, 60 ], [ 70, 56 ] ].map { |column, row| read("width.raw").at((row * COLS) + column) }
    assert_operator ditch, :<, river
  end

  private
    # Each line: how wide the map says it is, then its points (metres from the south-west).
    def lay(*lines)
      heights = Array.new(SIDE * SIDE) { |i| STRIP.cover?(i % SIDE) ? 0 : ((100 + (i % SIDE * 0.01) + ((SIDE - (i / SIDE) - 620).abs * 0.02)) * 50).round }
      File.binwrite(path("land.raw"), heights.pack("v*"))
      # The land around, coarser, as a whole.
      wide = Array.new(100 * 100) { |i| 100 + (((i % 100 * 20) - 400) * 0.01) + (((99 - (i / 100)) * 20 - 400 - 620).abs * 0.02) }
      File.binwrite(path("wide.raw"), wide.pack("e*"))
      File.write(path("streams.txt"), lines.map { |width, *points| "#{width} 0 0 #{points.size} #{points.flatten.join(" ")}\n" }.join)
      File.write(path("gauges.txt"), "")
      File.write(path("params.txt"), { west: 0, north: SIDE, fine_cols: SIDE, fine_rows: SIDE, cell: 10, wide_west: -400, wide_north: SIDE + 400, wide_cell: 20, wide_cols: 100, wide_rows: 100 }.map { |name, value| "#{name} #{value}\n" }.join)
      Flood::Engine.new(@directory).run("channels")
    end

    def path(name) = File.join(@directory, name)
    def read(name, format = "e*") = File.binread(path(name)).unpack(format)
    def place(cell) = [ cell % COLS, cell / COLS ]

    # The cells the water of one goes through, down to where it leaves.
    def way_down(column, row)
      below = read("below.raw", "l<*")
      way = [ (row * COLS) + column ]
      way << below[way.last] while below[way.last] >= 0
      way.map { |cell| place(cell) }
    end

    def links
      count, *ends = File.binread(path("links.raw")).unpack("l<*")
      ends.first(count).zip(ends[count, count]).map { |pair| pair.map { |cell| place(cell) } }
    end
end

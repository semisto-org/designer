require "test_helper"

# The small valleys where a first team could start (native/flood/pilots.c), on
# land where a brook comes down from the north to a larger one that runs west;
# and the order they are told in.
class Flood::PilotsTest < ActiveSupport::TestCase
  SIDE = 1_200
  COLS = SIDE / 10
  # Where the brook runs, and the larger stream it meets (metres from the west, from the south).
  BROOK = 305
  STREAM = 205

  setup do
    @directory = Dir.mktmpdir
    lay
  end
  teardown { FileUtils.rm_rf(@directory) }

  test "a small valley ends where it meets a larger stream" do
    cell, km2, inside, _, south = brook
    assert_in_delta (SIDE - STREAM) / 10, cell / COLS, 2
    assert_includes 0.3..0.6, km2
    assert_equal 1.0, inside
    assert_operator south, :>, 0.7
    assert numbers.tally.except(0).values.any? { |cells| (cells - (km2 * 10_000)).abs <= 5 }, "its cells carry its number"
  end

  test "or some way up, above the floods of that one" do
    low, high = [ 0, 0.5 ].map { |rise| brook(rise:) }
    assert_in_delta 5, (low.first - high.first) / COLS, 2, "half a metre higher, on a slope of 1 %"
    assert_includes (low[1] * 0.85)..(low[1] * 0.99), high[1]
  end

  test "not one mostly in the next commune, nor one whose water comes from elsewhere" do
    assert brook(commune: ->(column, _) { column < 90 })
    assert_nil brook(commune: ->(column, _) { column < 34 })
    File.write(path("entries.txt"), "#{(5 * COLS) + (BROOK / 10)} 4.0\n")
    assert_nil brook
    assert brook(foreign: 100)
  end

  test "first the valley where most houses escape the summer storm, not one that sends its water to others" do
    effect = ->(houses, with, lower, higher = 0, peak = 0.5) { { "houses" => houses, "houses_with" => with, "houses_lower" => lower, "houses_higher" => higher, "less_peak" => peak } }
    july = effect.(8, 8, 0)
    pilots = { most: [ july, effect.(9, 2, 9) ], lower: [ july, effect.(9, 6, 9) ], peak: [ july, effect.(9, 6, 3, 0, 0.9) ], same: [ july, effect.(9, 6, 3) ],
               worse: [ effect.(8, 9, 0, 4), effect.(9, 6, 9) ], unknown: [ { "less_peak" => 0.1 }, effect.(0, 0, 0) ] }
    service = Flood::Pilots.allocate
    assert_equal %i[most lower peak same unknown worse], pilots.sort_by { |_, (storm, summer)| service.send(:rank, { "storm" => storm, "summer" => summer }) }.map(&:first)
  end

  private
    def lay
      heights = Array.new(SIDE * SIDE) { |i| (height(i % SIDE, SIDE - (i / SIDE)) * 50).round }
      File.binwrite(path("land.raw"), heights.pack("v*"))
      File.binwrite(path("wide.raw"), Array.new(100 * 100) { |i| height((i % 100 * 20) - 400, SIDE + 400 - (i / 100 * 20)) }.pack("e*"))
      brooks = [ [ 3, [ SIDE - 1, STREAM ], [ 0, STREAM ] ], [ 1, [ BROOK, SIDE - 1 ], [ BROOK, STREAM ] ] ]
      File.write(path("streams.txt"), brooks.map { |width, *points| "#{width} 0 0 #{points.size} #{points.flatten.join(" ")}\n" }.join)
      File.write(path("gauges.txt"), "")
      parameters(west: 0, north: SIDE, fine_cols: SIDE, fine_rows: SIDE, cell: 10, wide_west: -400, wide_north: SIDE + 400, wide_cell: 20, wide_cols: 100, wide_rows: 100, cols: COLS, rows: COLS)
      Flood::Engine.new(@directory).run("channels")
      File.write(path("entries.txt"), "")
    end

    # Down to the larger stream from both sides and with it to the west; or to the brook, and with it to the south.
    def height(x, y)
      slope = 100 + (x * 0.01) + ((y - STREAM).abs * 0.05)
      y < STREAM ? slope : [ slope, 100 + (BROOK * 0.01) + ((y - STREAM) * 0.01) + ((x - BROOK).abs * 0.3) ].min
    end

    def valleys(rise: 0, foreign: 0.1, commune: ->(*) { true })
      File.binwrite(path("commune.raw"), Array.new(COLS * COLS) { |i| commune.(i % COLS, i / COLS) ? 1 : 0 }.pack("C*"))
      parameters(pilot_least: 0.2, pilot_most: 0.6, pilot_inside: 0.8, pilot_foreign: foreign, pilot_rise: rise, pilot_up: 400)
      Flood::Engine.new(@directory).run("pilots")
      File.readlines(path("pilots.txt")).map { |line| line.split.then { |cell, *figures| [ cell.to_i, *figures.map(&:to_f) ] } }
    end

    # The brook's own valley.
    def brook(**) = valleys(**).find { |cell, *| cell % COLS == BROOK / 10 }

    def parameters(**values) = File.write(path("params.txt"), values.map { |name, value| "#{name} #{value}\n" }.join, mode: "a")
    def numbers = File.binread(path("pilots.raw")).unpack("S<*")
    def path(name) = File.join(@directory, name)
end

require "test_helper"

# How the water moves (native/flood/storm.c), then how it is shown (native/flood/sheets.c).
class Flood::StormTest < ActiveSupport::TestCase
  COLS = 96
  ROWS = 40
  STREAM = 20
  HOURS = 3
  NOWHERE = 1e9
  # Pixels half as wide as a cell: where the four corners of the picture fall (pixels.h).
  PLACES = [ "2 2 #{COLS * 2}", *[ 0, COLS ].product([ 0, COLS ]).map { |down, across| "#{across + 0.25} #{down + 0.25}" } ].join("\n")

  setup { @directory = Dir.mktmpdir }
  teardown { FileUtils.rm_rf(@directory) }

  # Its banks go up and down by twenty centimetres, as real ones do on cells of 10 m.
  test "a full stream goes down smoothly, without waves that stand still" do
    bank = ->(column) { 100 + (column * 0.03) + (column.even? ? 0 : 0.2) }
    lay ground: ->(column, row) { bank[column] + ((row - STREAM).abs * 0.05) }, bed: ->(column) { 98.8 + (column * 0.03) }, flow: 25
    said = run_storm

    way = (6..88).map { |column| (STREAM * COLS) + column }
    surfaces = way.map { |cell| @ground[cell] + ((hour(HOURS - 1)[cell] - 10_000) / 1000.0) }
    assert_operator way.count { |cell| hour(HOURS - 1)[cell] > 10_000 }, :>, way.size / 2, "over its banks"
    up = surfaces.each_cons(2).map { |below, above| below - above }.max
    assert_operator up, :<, 0.05, "nowhere higher than the water behind it"
    assert_in_delta 0, said.last.fetch("off"), 0.0001
  end

  test "the water of a terrace does not hang over the slope below it" do
    # Terraces a metre lower each time, to the west; six centimetres of water on one of them.
    lay ground: ->(column, _row) { 100 + column }, bed: ->(_column) { NOWHERE }, flow: 0
    levels = Array.new(COLS * ROWS, 10_010)
    (15..25).each { |row| levels[(row * COLS) + 50] = 10_060 }
    File.binwrite(path("levels.raw"), (levels * HOURS).pack("v*"))
    show

    depths = (0...COLS * 2).map { |x| surface_at(x) - (99.75 + (x / 2.0)) if surface_at(x).positive? }.compact
    assert_not_empty depths
    assert_operator depths.max, :<, 0.1, "no deeper than on the terrace"
  end

  test "a pool keeps its level up to its banks" do
    lay ground: ->(column, _row) { (45..55).cover?(column) ? 100 : 102 }, bed: ->(_column) { NOWHERE }, flow: 0
    levels = Array.new(COLS * ROWS) { |cell| (45..55).cover?(cell % COLS) ? 11_000 : 0 }
    File.binwrite(path("levels.raw"), (levels * HOURS).pack("v*"))
    show

    assert_equal [ 101.0 ], (90..110).map { |x| surface_at(x) }.uniq
  end

  private
    def lay(ground:, bed:, flow:)
      @ground = Array.new(COLS * ROWS) { |cell| ground[cell % COLS, cell / COLS].to_f }
      stream = ->(cell) { cell / COLS == STREAM && bed[0] < NOWHERE }
      every = ->(&value) { Array.new(COLS * ROWS, &value) }
      write "ground.raw", @ground
      write "bed.raw", every.() { |cell| stream[cell] ? bed[cell % COLS] : NOWHERE }
      write "width.raw", every.() { |cell| stream[cell] ? 5 : 0 }
      write "pipe.raw", every.() { NOWHERE }
      write "upstream.raw", every.() { |cell| stream[cell] ? 50 : 0 }
      write "below.raw", every.() { |cell| stream[cell] && (cell % COLS).positive? ? cell - 1 : -1 }, "l<*"
      %w[cover.raw canal.raw].each { |name| write name, every.() { 0 }, "C*" }
      from = (1...COLS).map { |column| (STREAM * COLS) + column }
      from = [] unless stream[from.first]
      File.binwrite(path("links.raw"), [ from.size ].pack("l<") + from.pack("l<*") + from.map(&:pred).pack("l<*") + from.map { 10.0 }.pack("e*"))
      File.write(path("classes.txt"), "0 0 0 0.05 0\n")
      File.write(path("rain.txt"), "1 #{HOURS}\n0 0\n#{"0\n" * HOURS}")
      File.write(path("inflows.txt"), "1 1 #{HOURS + 1}\n#{(STREAM * COLS) + COLS - 2} 50 0\n#{"#{flow / 50.0}\n" * (HOURS + 1)}")
      File.write(path("sites.txt"), "")
      File.write(path("params.txt"), { cols: COLS, rows: ROWS, cell: 10, hours: HOURS, percolation_mm_h: 0, stream_roughness: 0.04, wide: COLS * 2, high: ROWS * 2 }.map { |name, value| "#{name} #{value}\n" }.join)
    end

    def run_storm = [].tap { |said| Flood::Engine.new(@directory).run("storm") { |line| said << line } }

    def show
      File.write(path("places.txt"), PLACES)
      Flood::Engine.new(@directory).run("sheets")
    end

    def hour(number) = File.binread(path("levels.raw"), COLS * ROWS * 2, number * COLS * ROWS * 2).unpack("v*")
    # The highest water of all, along the middle of the land (m).
    def surface_at(x) = File.binread(path("sheets.raw"), 2, (HOURS * COLS * ROWS * 4 * 3) + (((ROWS * COLS * 2) + x) * 2)).unpack1("v") * 0.01

    def write(name, values, format = "e*") = File.binwrite(path(name), values.pack(format))
    def path(name) = File.join(@directory, name)
end

require "test_helper"

class Maquette::WaterTest < ActiveSupport::TestCase
  # Land falling 1 m every 10 m eastward, from 100 m.
  setup do
    @frame = Maquette::Frame.new([ 0, 0, 200, 100 ], srid: 3812)
    @directory = Dir.mktmpdir
    @grid = Maquette::HeightGrid.create(File.join(@directory, "terrain.raw"), @frame)
    @grid.write((Vips::Image.xyz(200, 100).extract_band(0) * -0.1 + 100).cast(:float), 0, 0)
    @water = Maquette::Water.new(@grid)
  end

  teardown { FileUtils.rm_rf(@directory) }

  def box(x, y, width, height) = [ [ x, y ], [ x, y + height ], [ x + width, y + height ], [ x + width, y ], [ x, y ] ]
  def heights(surface) = surface.points.flatten(1).map(&:last)

  test "a pond lies flat, near the foot of its banks" do
    levels = heights(@water.call(id: 1, kind: nil, rings: [ box(20, 20, 8, 30) ]))
    assert_equal 1, levels.uniq.size
    assert_in_delta 97.4, levels.first, 0.2
  end

  test "a river runs down with its banks" do
    levels = heights(@water.call(id: 1, kind: nil, rings: [ box(20, 20, 150, 6) ]))
    assert_in_delta 97.7, levels.max, 0.2
    assert_in_delta 82.7, levels.min, 0.2
  end

  test "a puddle, or water where nothing was surveyed, is left out" do
    assert_nil @water.call(id: 1, kind: nil, rings: [ box(20, 20, 3, 3) ])
    assert_nil @water.call(id: 1, kind: nil, rings: [ box(500, 20, 30, 30) ])
  end
end

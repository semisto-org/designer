require "test_helper"
require_relative "../../test_helpers/client_walk_test_helper"

class Walks::RastersTest < ActiveSupport::TestCase
  include ClientWalkTestHelper

  setup { @terrain = walking_map.terrain }

  def cells(file) = ActiveSupport::Gzip.decompress(file[:io].read).unpack("v*")

  def with_cells(most)
    before = Walks::Rasters::CELLS
    silence_warnings { Walks::Rasters.const_set(:CELLS, most) }
    yield
  ensure
    silence_warnings { Walks::Rasters.const_set(:CELLS, before) }
  end

  test "a small land travels as it is, without the source's name nor its version" do
    rasters = Walks::Rasters.new(@terrain)
    assert_equal @terrain.grid.download.unpack("v*"), cells(rasters.files[:grid])
    assert_equal [ @terrain.cols, @terrain.rows, @terrain.step ], rasters.geometry.values_at("cols", "rows", "step")
    assert_equal "© SPW (test)", rasters.geometry["attribution"]
    assert_not_includes rasters.geometry.to_json, "SPW de test"
    assert_equal [ "walk" ], rasters.files.values.map { _1[:filename] }.uniq
  end

  test "a large land gives up cells, each where it was, the picture cut with them" do
    all = @terrain.grid.download.unpack("v*")
    with_cells(@terrain.cols * @terrain.rows / 3) do
      rasters = Walks::Rasters.new(@terrain)
      geometry = rasters.geometry
      every = (geometry["step"] / @terrain.step).round
      assert_equal 2, every
      assert_equal [ (@terrain.cols - 1) / 2 + 1, (@terrain.rows - 1) / 2 + 1 ], geometry.values_at("cols", "rows")
      assert_equal @terrain.cell_size_m * 2, geometry["cellSizeM"]
      kept = cells(rasters.files[:grid])
      assert_equal geometry["cols"] * geometry["rows"], kept.size
      assert_equal all[(2 * 3) * @terrain.cols + 2 * 4], kept[3 * geometry["cols"] + 4]
      assert_equal geometry["cols"] * geometry["rows"], ActiveSupport::Gzip.decompress(rasters.files[:landcover][:io].read).bytesize
      assert_operator [ geometry.dig("texture", "width"), geometry.dig("texture", "height") ].max, :<=, Walks::Rasters::PICTURE_SIDE
    end
  end

  test "a picture that cannot be read is left out, the relief stays" do
    @terrain.texture.attach(io: StringIO.new(ReliefTestHelper::JPEG), filename: "x.jpg", content_type: "image/jpeg")
    rasters = Walks::Rasters.new(@terrain)
    assert_nil rasters.geometry["texture"]
    assert_equal %i[grid surface landcover], rasters.files.keys
  end
end

require "test_helper"

class Relief::FlowGridTest < ActiveSupport::TestCase
  Ground = Data.define(:cols, :rows, :z_min) do
    def nodata = 65_535
    def z_unit = 0.01
    def cell_size_m = 1.0
    def step = 1.5
    def west = 0.0
    def north = 0.0
    def lat0 = 50.0
    def margin_m = 0.0
  end

  test "the water of the shared ground goes where the browser sends it" do
    # The same file is read by test/frontend/relief/flow.test.ts.
    ground = JSON.parse(file_fixture("flow_ground.json").read)
    grid = grid_of(ground["cols"], ground["rows"], ground["heights"])

    assert_equal ground["receivers"], grid.receivers
    assert_equal ground["accumulation"], grid.accumulation
  end

  test "a mountain ground drains the same way on both sides, near ties included" do
    ground = JSON.parse(file_fixture("flow_ground_high.json").read)
    grid = grid_of(ground["cols"], ground["rows"], ground["heights"], z_min: ground["z_min"])

    assert_equal ground["receivers"], grid.receivers
    assert_equal ground["accumulation"], grid.accumulation
  end

  test "on a plain slope every cell gathers the strip above it" do
    # 10 % to the south, 1 % to the east: the steepest neighbour is due south.
    grid = grid_of(30, 30, Array.new(900) { |i| 1000 - (i / 30) * 10 - (i % 30) })

    (5..25).each { |c| assert_equal 21, grid.accumulation[20 * 30 + c] }
  end

  private
    def grid_of(cols, rows, heights, z_min: 100.0)
      Relief::FlowGrid.new(Ground.new(cols:, rows:, z_min:), heights:)
    end
end

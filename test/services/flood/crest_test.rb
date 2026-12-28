require "test_helper"

class Flood::CrestTest < ActiveSupport::TestCase
  test "the line along a dam runs from one end to the other, whatever the order of its cells" do
    cells = (0..9).to_h { |x| [ [ x, x / 2 ], 50 - x ] }.to_a.shuffle(random: Random.new(1)).to_h
    line = Flood::Crest.new(cells).line
    assert_equal 10, line.size
    assert_equal [ [ 0, 0 ], [ 9, 4 ] ], [ line.first, line.last ].map { |column, row, _| [ column, row ] }.sort
    assert_equal (41..50).to_a, line.map(&:last).sort, "the land under each"
    assert_operator line.each_cons(2).map { |a, b| Math.hypot(b[0] - a[0], b[1] - a[1]) }.max, :<, 1.5
  end

  test "one cell is no line" do
    assert_empty Flood::Crest.new({ [ 3, 3 ] => 50 }).line
  end
end

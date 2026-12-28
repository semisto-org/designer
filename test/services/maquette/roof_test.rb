require "test_helper"

class Maquette::RoofTest < ActiveSupport::TestCase
  def fit(width, depth)
    ring = [ [ 0, 0 ], [ width, 0 ], [ width, depth ], [ 0, depth ], [ 0, 0 ] ]
    cells = (0...width).to_a.product((0...depth).to_a)
    xs = cells.map { |i, _| i + 0.5 }
    ys = cells.map { |_, j| j + 0.5 }
    Maquette::Roof.fit([ ring ], xs, ys, xs.zip(ys).map { |x, y| yield(x, y) }, cells.map(&:first), cells.map(&:last))
  end

  test "a gable roof has two slopes that meet at the ridge" do
    faces = fit(14, 10) { |_x, y| 8 - ((y - 5).abs * 0.8) }
    assert_equal 2, faces.size
    ridge = faces.map { |face| face.ring.map { |p| p[2] }.max }
    ridge.each { |height| assert_in_delta 8, height, 0.4 }
    assert_in_delta 140, faces.sum { |face| Maquette::Rings.area(face.ring).abs }, 0.5
  end

  test "a flat roof stays one face, a lower annex another with a wall between them" do
    assert_equal 1, fit(12, 12) { 6.0 }.size
    faces = fit(20, 10) { |x, _y| x < 12 ? 9.0 : 3.0 }
    assert_equal [ 3, 9 ], faces.map { |face| face.ring.sum { |p| p[2] }.fdiv(face.ring.size).round }.sort
    # The higher one's wall stops on the lower roof.
    high = faces.max_by { |face| face.ring.first[2] }
    assert(high.walls.compact.flatten.any? { |low| (low - 3).abs < 0.5 })
  end

  test "a building nobody measured gets a level roof" do
    ring = [ [ 0, 0 ], [ 8, 0 ], [ 8, 6 ], [ 0, 6 ], [ 0, 0 ] ]
    face = Maquette::Roof.level([ ring ], 5.5).sole
    assert_equal [ 5.5 ], face.ring.map { |p| p[2] }.uniq
  end

  test "an official outline that crosses itself still gets its roof" do
    bow = [ [ 0, 0 ], [ 8, 6 ], [ 8, 0 ], [ 0, 6 ], [ 0, 0 ] ]
    assert_equal 2, Maquette::Roof.level([ bow ], 5.5).size
  end
end

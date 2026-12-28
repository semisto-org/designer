require "test_helper"

class Flood::RowsTest < ActiveSupport::TestCase
  VALUES = { "headland_m" => 8, "flat" => 0.015, "rows" => [ [ 8, 5, "nut", "alder" ], [ 4, 3, "hazel" ] ] }.freeze
  FIELD = [ [ [ 0, 0 ], [ 0, 60 ], [ 100, 60 ], [ 100, 0 ], [ 0, 0 ] ] ].freeze

  test "the rows lie across the slope, kinds taking turns, a headland free all around" do
    plants = Flood::Rows.new(FIELD, [ 0.05, 0 ], VALUES).each.to_a
    rows = plants.group_by(&:last).values
    # Down to the east: each row runs north and south.
    rows.each { |row| assert_operator row.map { |_, (x, _), _| x }.minmax.reduce(:-).abs, :<, 0.01 }
    assert plants.all? { |_, (x, y), _| x.between?(8, 92) && y.between?(7.99, 52.01) }
    assert_equal %w[nut alder nut], rows.first.first(3).map(&:first)
    assert_equal %w[hazel], rows.second.map(&:first).uniq
    across = rows.map { |row| row.first[1][0] }.sort
    assert_equal [ 4, 8 ], across.each_cons(2).map { |a, b| (b - a).round }.uniq.sort
  end

  test "on a slope that falls to the south-east, the rows run from south-west to north-east" do
    square = [ [ [ 0, 0 ], [ 0, 200 ], [ 200, 200 ], [ 200, 0 ], [ 0, 0 ] ] ]
    rows = Flood::Rows.new(square, [ 0.05, 0.05 ], VALUES).each.group_by(&:last).values.select { |row| row.size > 2 }
    assert_predicate rows, :any?
    # Metres go up to the north: a row that stays level goes as far north as east.
    rows.each { |row| row.each_cons(2) { |(_, (x, y), _), (_, (a, b), _)| assert_in_delta a - x, b - y, 0.01 } }
  end

  test "on flat land they follow the longest side" do
    rows = Flood::Rows.new(FIELD, [ 0.001, 0.002 ], VALUES).each.group_by(&:last).values
    rows.each { |row| assert_operator row.map { |_, (_, y), _| y }.minmax.reduce(:-).abs, :<, 0.01 }
  end

  test "a hole in the field stays free, and a corner too small to turn in is left" do
    pond = [ [ 40, 20 ], [ 60, 20 ], [ 60, 40 ], [ 40, 40 ], [ 40, 20 ] ]
    plants = Flood::Rows.new([ *FIELD, pond ], [ 0, 0.05 ], VALUES).each.to_a
    assert plants.none? { |_, (x, y), _| x.between?(40, 60) && y.between?(20, 40) }
    corner = [ [ [ 0, 0 ], [ 0, 30 ], [ 30, 30 ], [ 30, 0 ], [ 0, 0 ] ] ]
    assert_empty Flood::Rows.new(corner, [ 0, 0.05 ], VALUES).each.to_a
  end
end

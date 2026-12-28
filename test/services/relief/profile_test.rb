require "test_helper"

# The same ground and figures as test/frontend/drawing/profile.test.ts: the
# MCP and « Mesurer » must say the same slopes.
class Relief::ProfileTest < ActiveSupport::TestCase
  # Flat for 20 m, down 1 m over 5 m, flat again to 40 m.
  BANK = (0..40).map { |d| { d: d, z: 100 - (d - 20).clamp(0, 5) * 0.2 } }

  test "gives the rise, the mean slope and where the steepest stretch lies" do
    profile = Relief::Profile.new(BANK).as_json
    assert_equal({ startM: 100.0, endM: 99.0, riseM: -1.0, meanSlopePct: -2.5, steepest: { slopePct: -20.0, from: 20.0, to: 25.0 } }, profile)
  end

  test "reads the known ground only, and says nothing without relief" do
    ground = [ { d: 0, z: nil }, { d: 10, z: 50 }, { d: 20, z: 51 }, { d: 30, z: nil } ]
    assert_equal 10.0, Relief::Profile.new(ground).as_json[:meanSlopePct]
    assert_nil Relief::Profile.new([ { d: 0, z: nil }, { d: 10, z: nil } ]).as_json
  end
end

require "test_helper"
require "test_helpers/flood_test_helper"

class Flood::SettingsTest < ActiveSupport::TestCase
  test "what a region says of its soils and works; where it does not, nothing is claimed" do
    bare = Flood::Settings.new(FloodTestHelper::FLOOD.deep_merge("storms" => { "2021-07" => { "free" => nil, "free_works" => nil } }).except("thin_water"))
    assert_equal({ thin_m: 0.1, thin_rougher: 1 }, bare.thin_water, "as rough whatever its depth")
    assert_equal 1, bare.free_works("2021-07"), "ponds and trenches are empty"

    known = Flood::Settings.new(FloodTestHelper::FLOOD.deep_merge("thin_water" => { "under_m" => 0.05, "rougher" => 3 }, "storms" => { "2021-07" => { "free" => 0.2, "free_works" => 0.5 } }))
    assert_equal({ thin_m: 0.05, thin_rougher: 3 }, known.thin_water)
    assert_equal [ 0.2, 0.5 ], [ known.free_share("2021-07"), known.free_works("2021-07") ]
  end
end

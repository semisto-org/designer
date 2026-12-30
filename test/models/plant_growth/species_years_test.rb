require "test_helper"

class PlantGrowth::SpeciesYearsTest < ActiveSupport::TestCase
  test "a size for each year, growing to the adult one" do
    apple = plant_species(:apple)
    apple.update!(production_start_year: 4)
    data = PlantGrowth::SpeciesYears.new(apple).as_json
    heights = data[:sizes].map(&:first)
    assert_equal 30, heights.size
    assert_equal heights.sort, heights
    assert_operator heights.first, :<, data[:heightM] / 2
    assert_in_delta data[:heightM], heights.last, data[:heightM] * 0.05
    assert_equal 4, data[:fruitsFrom]
  end
end

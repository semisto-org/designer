require "test_helper"

class ObservedClimate::ChillTest < ActiveSupport::TestCase
  test "chill hours between 0 and 7.2 °C, winter by winter, named by their January" do
    hours = []
    (Date.new(2023, 10, 1)..Date.new(2024, 3, 31)).each do |date|
      24.times { |hour| hours << [ date, hour < 6 ? 3.0 : (hour < 8 ? -2.0 : 12.0) ] }
    end
    # An incomplete winter is left out.
    (Date.new(2024, 10, 1)..Date.new(2024, 11, 30)).each { |date| 24.times { hours << [ date, 5.0 ] } }
    days = (Date.new(2023, 1, 1)..Date.new(2023, 12, 31)).map { ObservedClimate::HourlySeries::Day.new(date: _1, tmin: 5, tmax: 20, tmean: 12.5, precip_mm: 0) }

    json = ObservedClimate::Chill.new(hours.each, days).as_json
    assert_equal({ "2024" => 183 * 6 }, json[:winters])
    assert_equal({ "2023" => (365 * 2.5).round }, json[:gdd_base10])
  end
end

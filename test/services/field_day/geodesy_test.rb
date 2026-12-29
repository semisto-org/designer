require "test_helper"
require "test_helpers/field_day_helper"

class FieldDay::GeodesyTest < ActiveSupport::TestCase
  include FieldDayHelper

  FIXTURE = Rails.root.join("test/fixtures/files/field_day_distances.json")

  test "a tape's length is that of PostGIS on ::geography, to the millimetre, from Andalusia to Finland" do
    random = Random.new(7)
    60.times do
      from = [ random.rand(-9.0..28.0), random.rand(36.0..66.0) ]
      to = FieldDay::Geodesy.travel(from, random.rand(-150.0..150.0), random.rand(-150.0..150.0))
      assert_in_delta postgis(from, to), FieldDay::Geodesy.distance(from, to), 0.001
    end
  end

  test "travelling so many metres puts one that far, on the right side" do
    to = FieldDay::Geodesy.travel(ORIGIN, 30, 40)
    assert_in_delta 50, postgis(ORIGIN, to), 0.001
    assert_in_delta 36.87, FieldDay::Geodesy.bearing(ORIGIN, to), 0.01
  end

  # The browser measures the same (test/frontend/relief/fieldDay.test.ts reads this file).
  test "the distances the browser is tested against are those of PostGIS" do
    JSON.parse(FIXTURE.read).each { |pair| assert_in_delta postgis(pair["from"], pair["to"]), pair["m"], 0.0001 }
  end
end

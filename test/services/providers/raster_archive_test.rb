require "test_helper"
require "test_helpers/maquette_test_helper"

class Providers::RasterArchiveTest < ActiveSupport::TestCase
  URL = "#{MaquetteTestHelper::SPW}/relief.zip".freeze

  setup do
    # Each cell tells its place: x + y / 1000.
    @zip = survey_zip(1000, 2000, reach: 40) { |x, y| (x - 1000) + ((y - 2000) / 1000.0) + 500 }
  end

  test "hands over the rows that cross the box, cut to it" do
    stub_request(:get, URL).to_return(body: @zip)
    shares = []
    cells = {}
    Providers::RasterArchive.new(URL).each_band([ 990.5, 1995.5, 1010.5, 2005.5 ], progress: ->(share) { shares << share }) do |band, col, row|
      band.to_a.each_with_index { |line, j| line.each_with_index { |value, i| cells[[ col + i, row + j ]] = value.first } }
    end
    assert_equal 200, cells.size
    assert_equal [ 0, 0 ], cells.keys.min
    assert_equal [ 19, 9 ], cells.keys.max
    # North-west cell: centre at x 991, y 2005.
    assert_in_delta 491.005, cells[[ 0, 0 ]], 0.001
    assert_in_delta 509.996, cells[[ 19, 9 ]], 0.001 + 0.001
    assert_equal 1.0, shares.last
  end

  test "starts again after a cut, then gives up" do
    stub_request(:get, URL).to_timeout.then.to_return(body: @zip)
    waits = []
    seen = 0
    Providers::RasterArchive.new(URL, sleeper: ->(seconds) { waits << seconds }).each_band([ 990.5, 1995.5, 1010.5, 2005.5 ]) { seen += 1 }
    assert_equal [ 30 ], waits
    assert_operator seen, :>, 0

    stub_request(:get, URL).to_timeout
    assert_raises(Providers::RasterArchive::Error) { Providers::RasterArchive.new(URL, sleeper: ->(_) { }).each_band([ 990.5, 1995.5, 1010.5, 2005.5 ]) { } }
  end

  test "refuses a box beyond the raster and a host nobody chose" do
    stub_request(:get, URL).to_return(body: @zip)
    assert_raises(Providers::RasterArchive::Error) { Providers::RasterArchive.new(URL).each_band([ 5000.5, 5000.5, 5010.5, 5010.5 ]) { } }
    assert_raises(Providers::GeoHttp::Forbidden) { Providers::RasterArchive.new("https://example.com/a.zip") }
  end
end

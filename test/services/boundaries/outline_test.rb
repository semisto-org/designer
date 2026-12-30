require "test_helper"

class Boundaries::OutlineTest < ActiveSupport::TestCase
  # Three plots side by side, as a cadastre gives them.
  class Plots
    def initialize(down: false) = @down = down

    def parcel_at(lng, _lat)
      raise Providers::GeoHttp::Unavailable, "down" if @down
      index = ((lng - 4.9) / 0.001).floor
      return nil unless index.between?(0, 2)
      Providers::Cadastre::Parcel.new(capakey: "P#{index}", label: "Parcelle #{index}", detail: nil, lng:, lat: 50.3405,
                                      geometry: Boundaries::OutlineTest.plot(4.9 + (index * 0.001), 4.901 + (index * 0.001)))
    end
  end

  def self.plot(west, east, south = 50.340, north = 50.341)
    { "type" => "MultiPolygon", "coordinates" => [ [ [ [ west, south ], [ east, south ], [ east, north ], [ west, north ], [ west, south ] ] ] ] }
  end

  setup do
    @map = maps(:ahinvaux)
    @map.update!(boundary: nil, parcels: [])
  end

  def outline(**) = Boundaries::Outline.new(@map.reload, cadastre: Plots.new(**))
  def touch(lng) = outline.touch(lng, 50.3405, was: outline.seal)

  test "a parcel touched joins the others; touched again it leaves, and the neighbours keep their edges" do
    assert_equal "none", outline.seal
    assert touch(4.9005).added
    assert touch(4.9015).added
    assert_equal %w[P0 P1], @map.reload.parcels
    assert_equal 1, @map.boundary.num_geometries, "shared edge merged"
    two = @map.area_m2

    refute touch(4.9005).added
    assert_equal %w[P1], @map.reload.parcels
    assert_in_delta two / 2, @map.area_m2, 0.5
    assert_equal [ 4.901, 50.340, 4.902, 50.341 ].map { _1.round(6) }, @map.bbox.map { _1.round(6) }

    touch(4.9015)
    assert_nil @map.reload.boundary
    assert_nil @map.area_m2
    assert_equal [], @map.parcels
  end

  test "drawn by hand it is kept as drawn, and mended when it crosses itself" do
    drawn = { "type" => "Polygon", "coordinates" => [ [ [ 4.9, 50.34 ], [ 4.9013, 50.3401 ], [ 4.9012, 50.3412 ], [ 4.9, 50.34 ] ] ] }
    outline.draw(drawn, was: "none", parcels: [])
    assert_equal drawn["coordinates"].first, @map.reload.geometry_geojson(:boundary).then { _1["type"] == "MultiPolygon" ? _1["coordinates"].first.first : _1["coordinates"].first }

    bow = { "type" => "Polygon", "coordinates" => [ [ [ 4.9, 50.34 ], [ 4.901, 50.341 ], [ 4.901, 50.34 ], [ 4.9, 50.341 ], [ 4.9, 50.34 ] ] ] }
    outline.draw(bow, was: outline.seal)
    assert @map.reload.boundary.valid?
    assert_operator @map.area_m2, :>, 0
  end

  test "someone else's change is never written over" do
    seen = outline.seal
    @map.update!(boundary: self.class.plot(4.9, 4.901))
    assert_raises(Boundaries::Outline::Clash) { outline.draw(self.class.plot(4.95, 4.951), was: seen) }
    assert_raises(Boundaries::Outline::Clash) { outline.touch(4.9015, 50.3405, was: seen) }
    # An element drawn meanwhile is no change of the outline.
    seen = outline.seal
    @map.touch
    assert_nothing_raised { outline.touch(4.9015, 50.3405, was: seen) }
  end

  test "what makes no outline is refused, and a silent cadastre says so" do
    line = { "type" => "LineString", "coordinates" => [ [ 4.9, 50.34 ], [ 4.91, 50.34 ] ] }
    flat = { "type" => "Polygon", "coordinates" => [ [ [ 4.9, 50.34 ], [ 4.91, 50.34 ], [ 4.9, 50.34 ] ] ] }
    junk = { "type" => "Polygon", "coordinates" => [ [ "a", nil, {}, [], 1, 2, 3, 4, 5 ] ] }
    [ line, flat, junk ].each { |bad| assert_raises(Boundaries::Outline::Error, bad.to_json) { outline.draw(bad, was: outline.seal) } }
    assert_equal I18n.t("map_data.parcels.nothing_here"), assert_raises(Boundaries::Outline::Error) { touch(4.99) }.message
    down = assert_raises(Boundaries::Outline::Error) { outline(down: true).touch(4.9005, 50.3405, was: outline.seal) }
    assert_equal I18n.t("map_data.parcels.errors.unreachable"), down.message
    assert_nil @map.reload.boundary
  end
end

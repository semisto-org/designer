require "test_helper"
require_relative "../../test_helpers/relief_test_helper"

class Relief::FirstReliefTest < ActiveSupport::TestCase
  include ReliefTestHelper

  Source = Struct.new(:key, :chunk_size)

  # A place without an outline: an address, nothing more.
  def place(lng: 4.9, lat: 50.34)
    configure_relief_region
    Map.create!(name: "Une adresse", owner: users(:michael), region: regions(:wallonia),
                center: RGeo::Geographic.spherical_factory(srid: 4326).point(lng, lat))
  end

  def extent(key, chunk, **)
    Relief::FirstRelief.extent(Struct.new(:x, :y).new(4.9, 50.34), provider: Source.new(key, chunk), **)
  end

  test "four hundred metres around the address, in the one request each service takes" do
    spw = extent("arcgis_elevation", 20_000)
    assert_equal 4.0, spw.cell_size_m
    assert_in_delta 400, spw.cols * 4, 12
    assert_operator spw.cells, :<=, 12_000

    ign = extent("geopf_altimetry", 5_000)
    assert_equal 6.0, ign.cell_size_m, "the IGN answers 5,000 points at most"
    assert_operator ign.cells, :<=, 5_000
  end

  test "wider, on coarser cells, still one request" do
    wide = extent("arcgis_elevation", 20_000, wide: true)
    assert_in_delta 1_000, wide.cols * wide.cell_size_m, 30
    assert_operator wide.cells, :<=, 12_000
  end

  test "a coarse European model covers a kilometre: four hundred metres would be a few of its heights" do
    europe = extent("copernicus_dem", 2_000_000)
    assert_in_delta 1_000, europe.cols * europe.cell_size_m, 30
  end

  test "it is a row of its own: nothing that reads the map's relief sees it" do
    map = place
    first = map.create_first_terrain!(status: "ready")
    assert first.first?
    assert_nil map.reload.terrain
    assert_equal first, map.first_terrain

    fine = map.create_terrain!
    assert_equal fine, map.reload.terrain
    assert_equal first, map.first_terrain
    assert_raises(ActiveRecord::RecordNotUnique) { MapTerrain.transaction(requires_new: true) { MapTerrain.create!(map:, detail_key: "first") } }
    assert_raises(ActiveRecord::RecordNotUnique) { MapTerrain.transaction(requires_new: true) { MapTerrain.create!(map:) } }

    map.destroy!
    assert_empty MapTerrain.where(id: [ first.id, fine.id ])
  end

  test "what the page is told, before, while and after" do
    map = place
    state = -> { Relief::FirstRelief.new(map.reload).as_json(file_url: ->(kind, _) { "/#{kind}" }) }
    assert_equal({ available: true, providerLabel: "SPW de test", hasPlace: true, relief: nil }, state.call)

    first = map.create_first_terrain!(status: "running", started_at: Time.current, margin_m: 200, cell_size_m: 4, provider: "arcgis_elevation", metadata: { "photo" => "coming" })
    told = state.call[:relief]
    assert_equal "running", told[:status]
    assert_equal "coming", told[:photo]
    assert_equal 400, told[:spanM]
    assert_nil told[:grid]
    assert_nil told[:sourceM]

    # Its worker died: said as a failure, to start again.
    first.update_columns(updated_at: 5.minutes.ago)
    assert_equal "failed", state.call[:relief][:status]
  end

  test "honest about a source coarser than its cells" do
    map = place
    map.create_first_terrain!(status: "failed", provider: "copernicus_dem", cell_size_m: 10)
    assert_equal 30.0, Relief::FirstRelief.new(map).as_json.dig(:relief, :sourceM)
  end
end

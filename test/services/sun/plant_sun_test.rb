require "test_helper"

class Sun::PlantSunTest < ActiveSupport::TestCase
  M_LAT = 1 / 111_320.0
  M_LNG = 1 / (111_320.0 * Math.cos(50.34 * Math::PI / 180))
  NONE = Providers::Pvgis.build({ "PVGIS_PROVIDER" => "none" })

  setup do
    @map = maps(:ahinvaux)
    @map.features.where(kind: %w[plant hedge building wall windbreak existing_tree]).delete_all
    @apple = plant(0, 0, :apple, planted_on: "2020-03-01")
  end

  def plant(east_m, north_m, species, planted_on: nil)
    props = { "species_id" => plant_species(species).id }
    props["planted_on"] = planted_on if planted_on
    @map.features.create!(layer: "plants", kind: "plant", properties: props,
                          geometry: point(lng: 4.905 + east_m * M_LNG, lat: 50.34 + north_m * M_LAT))
  end

  def sun(today: Date.new(2026, 12, 4)) = Sun::PlantSun.new(@map, provider: NONE, today:)

  test "an apple tree alone in the open gets the sky's sun, full sun in the season" do
    result = sun.for(@apple)

    assert_equal "flat", result[:horizon]
    assert_equal [ "today", 15, 30 ], result[:at_years].compact.map { _1[:key] }
    today = result[:at_years].first
    assert_in_delta 4430, today[:open_year_hours], 60
    assert_equal today[:open_year_hours], today[:year_hours], "nothing stands around it"
    assert_operator today[:season_hours_per_day], :>, 12
    assert_equal "full_sun", result[:light]
    assert_equal "good", result[:fit]
    assert_equal 12, result[:detail][:months].size
    assert_empty result[:detail][:blockers]
  end

  test "a tall alder planted just south shades it more as it grows, and is named" do
    alder = plant(0, -6, :alder, planted_on: "2020-03-01")
    result = sun.for(@apple)

    today, *later = result[:at_years].compact
    year30 = later.last
    assert_operator year30[:season_hours_per_day], :<, today[:season_hours_per_day]
    blocker = result[:detail][:blockers].first
    assert_equal alder.id, blocker[:id]
    assert_equal "S", blocker[:direction]
    assert_equal 6, blocker[:distance_m]
    assert_operator blocker[:season_hours_per_day], :>, 1
  end

  test "an espalier just south shades far less than the same tree left free" do
    tree = plant(0, -3, :alder, planted_on: "2000-03-01")
    free = sun.for(@apple)[:at_years].first[:season_hours_per_day]
    tree.update!(properties: tree.properties.merge("training" => "espalier", "kept_height" => 2, "kept_width" => 4, "espalier_bearing" => 90))
    kept = sun.for(@apple)[:at_years].first[:season_hours_per_day]
    assert_operator kept, :>, free
  end

  test "a deciduous neighbour lets the winter sun through, a building does not" do
    plant(0, -6, :alder, planted_on: "2000-03-01")
    shaded = sun.for(@apple)[:detail][:months]
    @map.features.where(kind: "plant").where.not(id: @apple.id).delete_all
    south, north = 50.34 - 14 * M_LAT, 50.34 - 6 * M_LAT
    west, east = 4.905 - 20 * M_LNG, 4.905 + 20 * M_LNG
    @map.features.create!(layer: "existing", kind: "building", properties: { "height_m" => 12 },
                          geometry: { "type" => "Polygon", "coordinates" => [ [ [ west, south ], [ east, south ], [ east, north ], [ west, north ], [ west, south ] ] ] })
    walled = sun.for(@apple)[:detail][:months]

    assert_operator shaded[11][:hours], :>, walled[11][:hours], "December: bare branches, but a solid building"
  end

  test "the plants for the AI, least sunny first, with what shades them" do
    plant(0, -6, :alder, planted_on: "2000-03-01")
    list = sun.plants
    assert_equal 2, list[:count]
    first = list[:plants].first
    assert_equal @apple.id, first[:id]
    assert_equal "sun", first[:exposures].sole
    assert first[:main_shade]
    assert_equal [ "today", "year_30" ], first[:hours_per_day].keys
  end

  test "not a plant of the design: nil" do
    hedge = @map.features.create!(layer: "structures", kind: "hedge", geometry: { "type" => "LineString", "coordinates" => [ [ 4.9, 50.3 ], [ 4.91, 50.3 ] ] })
    assert_nil sun.for(hedge)
  end
end

require "test_helper"

class SpeciesOnMyMapsTest < ActiveSupport::TestCase
  setup do
    @apple = plant_species(:apple)
    @map = maps(:ahinvaux)
    @michael = @map.owner
  end

  def mine(user = @michael, **) = SpeciesOnMyMaps.new(@apple, user, **)

  test "the maps someone can change, and whether the species is in their palette" do
    PaletteItem.where(map: @map).delete_all
    assert_equal [ @map.id, false ], mine.maps_json.find { _1[:id] == @map.id }.values_at(:id, :inPalette)
    @map.palette_items.create!(species: @apple)
    assert mine.maps_json.find { _1[:id] == @map.id }[:inPalette]
  end

  test "a reader compares with the map but cannot add to it, a stranger has nothing" do
    reader = User.create!(email_address: "lectrice@example.org", name: "Lise")
    assert_equal [ [], nil ], [ mine(reader).maps_json, mine(reader, map_id: @map.id).fit_json ]
    @map.memberships.create!(user: reader, role: "viewer")
    assert_empty mine(reader).maps_json
    assert_equal @map.id, mine(reader).fit_json.dig(:map, :id)
  end

  test "compares with the map asked for, else the last one touched" do
    other = Map.create!(name: "Coteau", owner: @michael, region: regions(:wallonia), center: "SRID=4326;POINT(4.4 50.8)")
    other.touch(time: 1.minute.from_now)
    assert_equal other.id, mine.fit_json.dig(:map, :id)
    fit = mine(map_id: @map.id.to_s).fit_json
    assert_equal @map.id, fit.dig(:map, :id)
    assert_includes PlantFit::TIERS, fit[:tier]
    assert_equal 2, (fit[:maps].map { _1[:id] } & [ @map.id, other.id ]).size
  end
end

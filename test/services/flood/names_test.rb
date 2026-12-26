require "test_helper"
require "test_helpers/territories_test_helper"
require "test_helpers/flood_test_helper"

class Flood::NamesTest < ActiveSupport::TestCase
  test "a stream's name, as people write it" do
    assert_equal "Escaille", Flood::Names.stream("ESCAILLE")
    assert_equal "Ruisseau de l'Escaille", Flood::Names.stream("ESCAILLE", "Ruisseau de l'")
    assert_equal "La Sennette", Flood::Names.stream("la SENNETTE (bras)")
    assert_equal "Ruisseau du Pont à Vache", Flood::Names.stream("PONT à VACHE", "Ruisseau du")
    assert_equal "Train-Nethen", Flood::Names.stream("TRAIN-NETHEN - bras gauche"), "a hyphen inside a name is part of it"
    assert_nil Flood::Names.stream("", "Ruisseau de")
    assert_nil Flood::Names.stream(nil)
  end

  test "the nearest place and stream, not too far, and nobody's farm" do
    territory = make_valley(make_team("Semisto", admin: users(:michael)))
    stub_storm
    stub_countryside
    land = Flood::Land.new(territory.model, Flood::Settings.for(territory.region), Dir.tmpdir)
    names = Flood::Names.new(FloodTestHelper::FLOOD.dig("regenerated", "maps", "names"), land, [ [ "Ry", [ [ @cx - 100, @cy ], [ @cx + 100, @cy ] ] ], [ nil, [ [ @cx, @cy + 50 ], [ @cx + 1, @cy + 50 ] ] ] ])
    assert_equal({ place: "Le Fond", stream: "Ry" }, names.at(@cx + 100, @cy + 10))
    assert_equal({ place: "Le Fond" }, names.at(@cx, @cy + 80))
    assert_empty names.at(@cx + 5_000, @cy)
    assert_empty Flood::Names.new(nil, land, []).at(@cx, @cy), "a region without a map of names"
  end
end

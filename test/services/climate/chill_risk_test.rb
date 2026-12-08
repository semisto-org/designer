require "test_helper"

class Climate::ChillRiskTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    @apple = plant_species(:apple)
    @tree = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.906, lat: 50.341), properties: { "species_id" => @apple.id })
    winters = (2015..2024).to_h { [ _1.to_s, _1 >= 2022 ? 700 : 1100 ] }
    @climate = { "chill" => { "winters" => winters, "gdd_base10" => (2015..2024).to_h { [ _1.to_s, 1400 ] } } }
  end

  test "nothing while the species has no chill requirement" do
    assert_empty Climate::ChillRisk.new(@map, climate: @climate).lines
  end

  test "at risk for the last three winters once the requirement is known" do
    @apple.update!(chill_hours: 1000)
    line = Climate::ChillRisk.new(@map, climate: @climate).lines.sole
    assert_equal [ "chill", 3, 3, 10, { year: "2024", value: 700 } ], line.values_at(:kind, :since_years, :short_of_last, :of_last, :last)
    assert_equal [ @tree.id ], line[:feature_ids]

    key, kind, severity, ids, _point, title, why = Climate::ChillRisk.new(@map, climate: @climate).items.sole
    assert_equal [ "chill:chill:#{@apple.id}-", "chill", "high", [ @tree.id ] ], [ key, kind, severity, ids ]
    assert_match "3", title
    assert_match "1000", why
  end

  test "a variety's own value wins, and summers too cool to ripen" do
    variety = @apple.varieties.create!(name: "Reinette", chill_hours: 600, growing_degree_days: 1500)
    @tree.update!(properties: @tree.properties.merge("variety_id" => variety.id))
    lines = Climate::ChillRisk.new(@map, climate: @climate).lines
    assert_equal [ "warmth" ], lines.map { _1[:kind] }
    assert_equal 10, lines.sole[:since_years]
  end

  test "without the observed cold" do
    @apple.update!(chill_hours: 1000)
    assert_empty Climate::ChillRisk.new(@map, climate: {}).lines
  end
end

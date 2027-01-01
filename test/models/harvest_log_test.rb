require "test_helper"

class HarvestLogTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    @apple = plant(plant_species(:apple), name: "n° 7 — Pommier")
    @old_apple = plant(plant_species(:apple), name: "n° 8 — Pommier")
    @comfrey = plant(plant_species(:comfrey))
  end

  test "lists the fruit plants, not the herbs, season by season" do
    note(@apple, 2026, 10, stage: "picked", amount: "heavy", uses: %w[juice], quantity_kg: 30)
    note(@apple, 2026, 7, stage: "on_tree", amount: "normal")
    note(@old_apple, 2026, 7, stage: "on_tree", amount: "none")

    log = HarvestLog.new(@map, season: 2026)
    ids = log.plants.map { _1[:featureId] }
    assert_includes ids, @apple.id
    refute_includes ids, @comfrey.id
    assert_equal (2022..2026).to_a, log.seasons

    row = log.plant(@apple.id)
    assert_equal({ status: "picked", amount: "heavy", uses: %w[juice], quantityKg: 30.0 }, row[:seasons][2026])
    assert_equal "none", log.plant(@old_apple.id)[:seasons][2026][:status]
    assert_equal 1, log.totals[:picked]
    assert_equal 1, log.totals[:none]
    assert_equal 30.0, log.totals[:quantityKg]
    assert_equal({ "juice" => 1 }, log.totals[:uses])
  end

  test "a tree still to plant is not listed, unless it already has lines" do
    young = plant(plant_species(:apple), name: "Pommier à planter", planted_on: nil)
    assert_nil HarvestLog.new(@map, season: 2026).plant(young.id)

    # Noted while marked as planted, then unmarked.
    young.update!(properties: young.properties.merge("planted_on" => "2020-03-01"))
    young.plant_harvests.create!(noted_on: Date.new(2026, 7, 1), stage: "on_tree", amount: "light")
    young.update!(properties: young.properties.except("planted_on"))
    row = HarvestLog.new(@map, season: 2026).plant(young.id)
    assert_nil row[:plantedOn]
  end

  test "a herb with a harvest line is listed too" do
    note(@comfrey, 2026, 6, stage: "picked")
    assert HarvestLog.new(@map, season: 2026).plant(@comfrey.id)
  end

  test "a woody plant without an edible fruit is never offered a harvest" do
    privet = species("Ligustrum vulgare", toxic_for: %w[humans dogs])
    elder = species("Sambucus nigra", toxic_for: %w[humans], edible_parts: %w[flower fruit])
    hazel = species("Corylus avellana", edible_parts: %w[seed])
    assert [ elder, hazel, plant_species(:apple) ].all? { HarvestLog.harvestable_species?(_1) }
    assert [ privet, plant_species(:alder), plant_species(:rosemary), nil ].none? { HarvestLog.harvestable_species?(_1) }

    ids = [ privet, plant_species(:alder) ].map { plant(_1).id }
    assert_empty HarvestLog.new(@map, season: 2026).plants.map { _1[:featureId] } & ids
  end

  test "lines already noted stay, but a toxic plant takes no new one" do
    privet = plant(species("Ligustrum vulgare", toxic_for: %w[humans]))
    alder = plant(plant_species(:alder))
    [ privet, alder, @comfrey ].each { note(_1, 2026, 9, stage: "picked") }

    log = HarvestLog.new(@map, season: 2026)
    assert_equal "picked", log.plant(privet.id)[:seasons][2026][:status]
    refute log.plant(privet.id)[:harvestable]
    assert log.plant(alder.id)[:harvestable]
    assert log.plant(@comfrey.id)[:harvestable]
    assert log.plant(@apple.id)[:harvestable]
  end

  test "à surveiller only after three followed seasons in a row without fruit" do
    [ 2024, 2025 ].each { note(@apple, _1, 9, stage: "picked") }
    [ 2024, 2025 ].each { note(@old_apple, _1, 9, stage: "on_tree", amount: "none") }
    log = HarvestLog.new(@map, season: 2025)
    assert_equal 2, log.plant(@old_apple.id)[:quietSeasons]
    refute log.plant(@old_apple.id)[:watch]

    note(@apple, 2026, 9, stage: "picked")
    log = HarvestLog.new(@map, season: 2026)
    old = log.plant(@old_apple.id)
    assert_equal 3, old[:quietSeasons]
    assert old[:watch]
    assert_nil old[:lastBore]
    refute log.plant(@apple.id)[:watch]
    assert_equal 2026, log.plant(@apple.id)[:lastBore]
    assert_equal [ 2024, 2025, 2026 ], log.followed_seasons
  end

  test "an alternating tree is not flagged" do
    [ 2024, 2026 ].each { note(@old_apple, _1, 9, stage: "picked") }
    note(@apple, 2025, 9, stage: "picked")
    assert_equal 0, HarvestLog.new(@map, season: 2026).plant(@old_apple.id)[:quietSeasons]
  end

  test "a young tree is not blamed before it can bear" do
    plant_species(:apple).update!(production_start_year: 4)
    young = plant(plant_species(:apple), planted_on: Date.new(2024, 11, 20))
    [ 2024, 2025, 2026 ].each { note(@apple, _1, 9, stage: "picked") }
    row = HarvestLog.new(@map, season: 2026).plant(young.id)
    assert_equal 2028, row[:bearingFrom]
    assert_equal 0, row[:quietSeasons]
    refute row[:watch]
  end

  test "the varieties of the place, by what they are good for and what was done with them here" do
    variety = plant_varieties(:reinette)
    variety.update!(uses: %w[juice], picking_month: 9, eating_until_month: 10)
    tree = plant(plant_species(:apple), name: "n° 12", variety:)
    note(tree, 2026, 9, stage: "picked", uses: %w[cooking])

    row = HarvestLog.new(@map, season: 2026).varieties.find { _1[:id] == variety.id }
    assert_equal "weeks", row[:keeping]
    assert_equal 1, row[:plants]
    assert_equal({ "cooking" => 1 }, row[:here])
  end

  private
    def species(latin_name, **attributes)
      PlantSpecies.create!(latin_name:, plant_type: "shrub", strata: "shrub", **attributes)
    end

    def plant(species, name: nil, planted_on: Date.new(2015, 3, 1), variety: nil)
      properties = { "species_id" => species.id, "variety_id" => variety&.id, "planted_on" => planted_on&.iso8601 }.compact
      @map.features.create!(layer: "plants", kind: "plant", name:, geometry: point, properties:)
    end

    def note(feature, year, month, **attributes)
      feature.plant_harvests.create!(noted_on: Date.new(year, month, 15), **attributes)
    end
end

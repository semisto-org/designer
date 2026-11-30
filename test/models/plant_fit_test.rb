require "test_helper"

# What a map says about its growing conditions, and how each species fits.
class PlantFitTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    regions(:wallonia).update!(settings: { "climate" => { "hardiness_zone" => 7 } })
  end

  def site = PlantFit::Site.new(Map.find(@map.id))

  def sheet!(constraints: {}, livestock: nil, keep_away: nil)
    project = { "constraints" => constraints }
    project["livestock"] = { "species" => livestock } if livestock
    project["who"] = { "keep_away" => keep_away } if keep_away
    @map.update!(project:)
  end

  def patch!(exposure)
    @map.features.create!(layer: "plants", kind: "patch", geometry: square(lng: 4.904, lat: 50.3395, size: 0.0002),
                          properties: { "exposure" => exposure })
  end

  def statuses(species) = site.fit(species).criteria.to_h { |c| [ c.key, c.status ] }

  test "with nothing known but the zone, only hardiness is judged" do
    assert_equal({ "hardiness" => "fits" }, statuses(plant_species(:apple)))
    assert_equal "fits", site.fit(plant_species(:apple)).tier
  end

  test "an unknown value is « unknown », never a fit" do
    plant_species(:apple).update!(hardiness_zone: nil, min_temperature_c: nil)
    fit = site.fit(plant_species(:apple))
    assert_equal "unknown", fit.criteria.first.status
    assert_equal "unknowns", fit.tier
    assert_nil site.excluded_by(plant_species(:apple)), "unknown hardiness does not rule a species out"
  end

  test "patch exposures, sheet moisture and soil type are judged" do
    patch!("shade")
    sheet!(constraints: { "soil" => %w[wet clay] })
    apple = statuses(plant_species(:apple))
    assert_equal "misfit", apple["exposure"], "an apple tree wants sun"
    assert_equal "partial", apple["moisture"], "moist soil, not wet"
    assert_equal "unknown", apple["soil_type"]
    assert_equal "one_misfit", site.fit(plant_species(:apple)).tier

    comfrey = statuses(plant_species(:comfrey))
    assert_equal "fits", comfrey["exposure"]
    assert_equal "unknown", comfrey["moisture"]
  end

  test "soil analyses outrank the sheet for soil type and pH" do
    sheet!(constraints: { "soil" => %w[sandy acidic] })
    assert_equal %w[sandy], site.signals["soil_type"].values
    assert_equal %w[acidic], site.signals["ph"].values
    assert_equal "sheet", site.signals["ph"].origin

    @map.soil_samples.create!(label: "S1", results: { "ph_water" => 7.9, "sand_pct" => 20, "silt_pct" => 30, "clay_pct" => 50 })
    assert_equal %w[clay], site.signals["soil_type"].values
    assert_equal %w[alkaline], site.signals["ph"].values
    assert_equal "soil_samples", site.signals["ph"].origin

    plant_species(:apple).update!(soil_ph: %w[neutral])
    assert_equal "partial", statuses(plant_species(:apple))["ph"]
    plant_species(:apple).update!(soil_ph: %w[acidic])
    assert_equal "misfit", statuses(plant_species(:apple))["ph"]
  end

  test "known facts rule a species out: hardiness, invasive, toxic for the project's animals" do
    assert_equal "hardiness", site.excluded_by(plant_species(:rosemary))
    assert_equal "invasive", site.excluded_by(plant_species(:robinia))
    plant_species(:comfrey).update!(toxic_for: %w[poultry])
    assert_nil site.excluded_by(plant_species(:comfrey))
    sheet!(livestock: %w[chickens])
    assert_equal "toxic", site.excluded_by(plant_species(:comfrey))
  end

  test "a criterion resting on a checked value is marked verified" do
    apple = plant_species(:apple)
    apple.record_provenance!(%w[hardiness_zone], source: "manual", status: "sourced")
    assert site.fit(PlantSpecies.find(apple.id)).criteria.first.verified
    apple.record_provenance!(%w[hardiness_zone], source: "manual", status: "to_verify")
    assert_not site.fit(PlantSpecies.find(apple.id)).criteria.first.verified
  end

  test "suggestions keep species of unknown hardiness after the known fits, and skip toxic ones" do
    plant_species(:alder).update!(hardiness_zone: nil)
    sheet!(livestock: %w[sheep])
    plant_species(:comfrey).update!(toxic_for: %w[sheep])
    result = PaletteSuggestions.new(Map.find(@map.id))
    by_name = result.suggestions.to_h { |s| [ s.species.latin_name, s ] }
    assert_equal "unknowns", by_name["Alnus glutinosa"].fit.tier
    assert_not by_name.key?("Symphytum officinale")
    json = result.as_json
    assert_equal 1, json[:excluded][:toxic]
    assert_equal 1, json[:excluded][:invasive]
    assert json[:suggestions].first.key?(:fit)
  end

  test "the sheet's « keep away » rules out plants toxic for people and pets" do
    plant_species(:comfrey).update!(toxic_for: %w[humans])
    assert_nil site.excluded_by(plant_species(:comfrey))
    sheet!(keep_away: %w[toxic_humans toxic_cats])
    assert_equal %w[humans cats], site.toxic_for
    assert_equal "toxic", site.excluded_by(plant_species(:comfrey))
    result = PaletteSuggestions.new(Map.find(@map.id))
    assert_not result.suggestions.map { |s| s.species.latin_name }.include?("Symphytum officinale")
    assert_equal 1, result.as_json[:excluded][:toxic]
    assert_equal %w[toxic_humans toxic_cats], result.as_json[:site][:keepAway]
  end

  test "keeping stings away drops the melliferous need from the suggestions" do
    assert_includes PaletteSuggestions.new(Map.find(@map.id)).send(:needs).map(&:first), "mellifere"
    sheet!(keep_away: %w[stings])
    assert_not_includes PaletteSuggestions.new(Map.find(@map.id)).send(:needs).map(&:first), "mellifere"
  end

  test "« keep away » is not personal: the AI reads it, the reason stays private" do
    sheet = ProjectSheet.parse({ "who" => { "keep_away" => %w[stings], "care" => "Allergie aux piqûres" } })
    shared = sheet.without_personal
    assert_equal %w[stings], shared.dig("who", "keep_away")
    assert_nil shared.dig("who", "care")
  end

  test "the wild plants noted in « Sol » speak to the suggestions: a compacted soil asks for nitrogen fixers first" do
    @map.palette_items.create!(species: plant_species(:alder), role: "support")
    assert_not_includes PaletteSuggestions.new(Map.find(@map.id)).send(:needs).map(&:first), "nitrogen_poor_soil"
    assert_nil site.poor_soil_plants

    @map.bioindicator_observations.create!(catalog_key: "plantain_majeur", abundance: "frequent")
    @map.bioindicator_observations.create!(catalog_key: "jonc_epars", abundance: "present")
    @map.bioindicator_observations.create!(catalog_key: "rumex_crepu", abundance: "rare")
    hints = site.soil_hints.index_by { _1[:key] }
    assert_includes hints["compaction"][:plants], "Plantain majeur"
    assert_equal [ "Plantain majeur", "Rumex crépu" ], site.poor_soil_plants
    # A wet soil by its plants, while the sheet says nothing.
    assert_equal({ values: [ "wet" ], origin: "bioindicators" }, site.signals["moisture"].as_json)
    assert_equal "nitrogen_poor_soil", PaletteSuggestions.new(Map.find(@map.id)).send(:needs).first.first
    assert site.as_json[:soilHints].any?
  end

  test "a species already drawn on the map is not suggested again" do
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9002, lat: 50.3401), properties: { "species_id" => plant_species(:alder).id })
    names = PaletteSuggestions.new(Map.find(@map.id)).suggestions.map { |s| s.species.latin_name }
    assert_not_includes names, "Alnus glutinosa"
  end
end

require "test_helper"

class Catalog::SeedLoaderTest < ActiveSupport::TestCase
  test "loads the starter catalogue idempotently, as semisto values to verify" do
    before = PlantSpecies.count
    counts = Catalog::SeedLoader.new.call
    assert_operator counts[:created] + counts[:updated], :>=, 80
    loaded = PlantSpecies.count
    assert_operator loaded - before, :>=, 70

    again = Catalog::SeedLoader.new.call
    assert_equal 0, again[:created]
    assert_equal loaded, PlantSpecies.count

    hazel = PlantSpecies.find_by_latin_name("Corylus avellana")
    assert hazel, "hazel is in the starter catalogue"
    assert_equal "semisto", hazel.provenance_for(:height_max_m).source
    assert_equal "to_verify", hazel.provenance_for(:height_max_m).status
    assert hazel.common_name.present?
    assert hazel.hardiness_zone.present?
    assert hazel.min_temperature_c.present?
  end

  test "latin synonyms are stored as names in latin, outside the French names" do
    Catalog::SeedLoader.new.call
    rosemary = PlantSpecies.find_by_latin_name("Salvia rosmarinus")
    assert_equal [ "Rosmarinus officinalis" ], rosemary.common_names.select { |n| n.language == "la" }.map(&:name)
    assert_equal "Romarin", rosemary.common_name
    assert_includes PlantSpecies.matching("Rosmarinus"), rosemary
    assert_equal rosemary, Imports::Claudy::SpeciesMatcher.new.find_species("Rosmarinus officinalis L.")
    assert PlantSpecies.find_by_latin_name("Reynoutria japonica").invasive_in?("BE")
  end

  test "fills an empty sheet, each value linked to the page it was read on, without touching a person's" do
    bramble = PlantSpecies.create!(latin_name: "Rubus ursinus", strata: "vine", height_max_m: 2, spread_max_m: 0.5, review_status: "reviewed")
    bramble.record_provenance!(%w[strata height_max_m spread_max_m], source: "user", status: "to_verify")
    cherry = PlantSpecies.create!(latin_name: "Prunus × kerrasis", strata: "shrub", review_status: "reviewed")
    2.times { Catalog::SeedLoader.new.call }

    [ bramble, cherry, PlantSpecies.find_by_latin_name("Prunus × cistena") ].each { assert HarvestLog.harvestable_species?(_1.reload), _1.latin_name }
    assert_equal [ 2, 0.5 ], [ bramble.height_max_m, bramble.spread_max_m ].map(&:to_f)
    assert_equal "user", bramble.provenance_for(:spread_max_m).source
    assert_equal "Cerisier nain rustique", cherry.common_name
    assert_match "agrireseau", cherry.provenance_for(:height_max_m).url
    assert_match "usask", cherry.provenance_for(:edible_parts).url
    assert_match "ndsu", cherry.provenance_for(:min_temperature_c).url
    assert_equal "to_verify", cherry.provenance_for(:edible_parts).status
  end

  test "keeps a value someone sourced elsewhere" do
    Catalog::SeedLoader.new.call
    hazel = PlantSpecies.find_by_latin_name("Corylus avellana")
    hazel.update!(height_max_m: 7.5)
    hazel.record_provenance!(%w[height_max_m], source: "trefle", upstream_source: "usda", status: "sourced")
    Catalog::SeedLoader.new.call
    assert_equal 7.5, hazel.reload.height_max_m.to_f
    assert_equal "trefle", hazel.provenance_for(:height_max_m).source
  end

  test "a re-run never reverts an imported value" do
    Catalog::SeedLoader.new.call
    hazel = PlantSpecies.find_by_latin_name("Corylus avellana")
    hazel.update!(height_max_m: 5.5)
    hazel.record_provenance!(%w[height_max_m], source: "terranova", status: "to_verify")
    Catalog::SeedLoader.new.call
    assert_equal 5.5, hazel.reload.height_max_m.to_f
    assert_equal "terranova", hazel.provenance_for(:height_max_m).source
  end

  test "a listed species leaves the review queue, unless a reviewer kept it off" do
    apple = PlantSpecies.create!(latin_name: "Malus sieversii", review_status: "proposed", height_max_m: 15)
    apple.record_provenance!(%w[height_max_m], source: "terranova", status: "to_verify")
    forsythia = PlantSpecies.create!(latin_name: "Forsythia intermedia", review_status: "rejected")
    Catalog::SeedLoader.new.call

    assert_equal "reviewed", apple.reload.review_status
    assert apple.reviewed_at
    assert_equal 15, apple.height_max_m
    assert_equal 4, apple.hardiness_zone
    assert_equal "rejected", forsythia.reload.review_status
    assert_includes PlantSpecies.matching("Spiraea × arguta"), PlantSpecies.find_by_latin_name("Spiraea arguta")
  end

  test "every seed entry uses canonical vocabulary" do
    entries = Catalog::SeedLoader.new.entries
    assert_equal entries.size, entries.map { |e| e["latin_name"].downcase }.uniq.size, "no duplicate latin names"
    entries.each do |entry|
      assert PlantVocabulary::STRATA.include?(entry["strata"]), "#{entry['latin_name']}: strata"
      PlantSpecies::LIST_FACETS.each do |facet|
        unknown = Array(entry[facet.to_s]) - PlantVocabulary.keys(facet)
        assert_empty unknown, "#{entry['latin_name']}: #{facet}"
      end
    end
  end

  test "loads the plant lists of Semisto projects under their own source" do
    path = Rails.root.join("db/seeds/plants/projects/walhain.yml").to_s
    assert_includes Catalog::SeedLoader.project_paths, path
    assert_not_includes Catalog::SeedLoader.default_paths, path
    source = Catalog::SeedLoader.project_source(path)
    assert_equal "semisto_walhain", source
    assert PlantSource.known?(source)

    counts = Catalog::SeedLoader.new([ path ], source:).call
    assert_equal 35, counts[:created] + counts[:updated]
    stipa = PlantSpecies.find_by_latin_name("Nassella tenuissima")
    assert_equal "reviewed", stipa.review_status
    assert_equal [ "Stipa tenuissima" ], stipa.common_names.select { _1.language == "la" }.map(&:name)
    assert_equal %w[semisto_walhain to_verify], stipa.provenance_for(:height_max_m).then { [ _1.source, _1.status ] }
    assert_equal(-15.0, stipa.min_temperature_c.to_f)
    assert_equal [ "Henrianne de Gerlache", "Mel Bee" ], PlantSpecies.find_by_latin_name("Rosa × hybrida").varieties.map(&:name)
    assert_equal 0, Catalog::SeedLoader.new([ path ], source:).call[:created]
  end
end

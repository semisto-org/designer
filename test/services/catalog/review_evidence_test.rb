require "test_helper"
require_relative "../../test_helpers/gbif_test_helper"
require_relative "../../test_helpers/plant_review_test_helper"

class Catalog::ReviewEvidenceTest < ActiveSupport::TestCase
  include GbifTestHelper
  include PlantReviewTestHelper

  test "each value is set against what the pages say" do
    species = proposed_species(values: { "height_max_m" => 1.0, "foliage_type" => "deciduous", "exposures" => %w[sun partial-shade],
                                         "edible_parts" => %w[leaf], "life_cycle" => "perennial", "growth_rate" => "slow" })
    page_says(species, "height_max_m", verdict: "contradicted", wikipedia_en: 0.4, pfaf: 1.0)
    page_says(species, "foliage_type", verdict: "confirmed", wikipedia_en: "deciduous")
    page_says(species, "exposures", verdict: "partial", wikipedia_en: %w[sun])
    page_says(species, "edible_parts", verdict: "confirmed", wikipedia_en: %w[leaf flower])
    page_says(species, "life_cycle", verdict: "confirmed", pfaf: "perennial")
    page_says(species, "flowering_months", verdict: "suggested", wikipedia_en: [ 6, 7 ])

    evidence = Catalog::ReviewEvidence.new(species)
    states = %w[height_max_m foliage_type exposures edible_parts life_cycle flowering_months growth_rate].index_with { evidence.state(_1) }
    assert_equal({ "height_max_m" => "decide", "foliage_type" => "ok", "exposures" => "partly", "edible_parts" => "decide",
                   "life_cycle" => "cross", "flowering_months" => "decide", "growth_rate" => "open" }, states)
    assert_equal %w[differs same], evidence.for("height_max_m").pluck(:relation)
    assert_equal [ true, false ], evidence.for("height_max_m").pluck(:citable)
    assert_equal "pfaf", evidence.cross_checked("life_cycle")
    assert_nil evidence.confirming("life_cycle"), "PFAF never becomes a source"
  end

  test "a strata unlike its neighbours of the catalogue is worth a look" do
    genus = PlantGenus.for_latin_name("Salvia nemorosa")
    %w[officinalis pratensis sclarea].each do |name|
      PlantSpecies.create!(latin_name: "Salvia #{name}", genus:, plant_type: "herbaceous", strata: "herbaceous")
    end
    species = proposed_species(values: { "strata" => "shrub", "plant_type" => "herbaceous" }, genus:)
    evidence = Catalog::ReviewEvidence.new(species)
    assert_equal({ value: "herbaceous", count: 3, genus: "Salvia" }, evidence.warning("strata"))
    assert_equal "decide", evidence.state("strata")
  end

  test "GBIF gives the common names in both languages, and says when the name is outdated" do
    with_cache do
      species = proposed_species("Salvia nemorossa", names: [ "Sauge Caradonna" ])
      known = PlantSpecies.create!(latin_name: "Salvia nemorosa")
      stub_gbif("Salvia nemorossa" => gbif_synonym("Salvia nemorossa", "Salvia nemorosa", accepted_key: 77))
      stub_gbif_common_names(77, [ [ "Sauge des bois", "fra", "Catalogue of Life" ], [ "Bossalie", "nld", "Soortenregister" ] ])

      evidence = Catalog::ReviewEvidence.new(species)
      assert_nil evidence.naming, "nothing is asked while a list is drawn"
      evidence.gbif!
      assert_equal [ "synonym", "Salvia nemorosa", known.id ], [ evidence.naming[:status], evidence.naming[:suggestedName], evidence.naming.dig(:existing, :id) ]
      assert evidence.doubtful_name?
      assert_equal [ "Sauge des bois", "differs" ], evidence.for("common_names").sole.values_at(:value, :relation)
      assert_equal [ "Bossalie", "adds" ], evidence.for("common_names_nl").sole.values_at(:value, :relation)
    end
  end

  private
    def with_cache
      previous, Rails.cache = Rails.cache, ActiveSupport::Cache::MemoryStore.new
      yield
    ensure
      Rails.cache = previous
    end
end

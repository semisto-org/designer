require "test_helper"
require_relative "../../test_helpers/gbif_test_helper"
require_relative "../../test_helpers/plant_review_test_helper"

class Catalog::ReviewPublisherTest < ActiveSupport::TestCase
  include ActiveJob::TestHelper
  include GbifTestHelper
  include PlantReviewTestHelper

  setup do
    @species = proposed_species(values: { "height_max_m" => 1.0, "foliage_type" => "deciduous", "life_cycle" => "perennial",
                                          "exposures" => %w[sun], "hardiness_zone" => 5 }, names: [ "Sauge Caradonna" ])
    page_says(@species, "height_max_m", verdict: "contradicted", wikipedia_en: 0.6)
    page_says(@species, "foliage_type", verdict: "confirmed", wikipedia_en: "deciduous")
    page_says(@species, "life_cycle", verdict: "confirmed", pfaf: "perennial")
    page_says(@species, "exposures", verdict: "partial", wikipedia_en: %w[partial-shade])
  end

  test "each value keeps where it comes from" do
    publish("fields" => {
      "height_max_m" => { "value" => 0.6, "how" => "take", "page" => "wikipedia_en", "url" => WIKIPEDIA },
      "exposures" => { "value" => %w[sun partial-shade], "how" => "take", "page" => "wikipedia_en" },
      "flowering_months" => { "value" => [ 6, 7 ], "how" => "edit", "page" => "observed" },
      "hardiness_zone" => { "value" => 4, "how" => "edit", "page" => "web", "url" => "https://example.org/salvia" },
      "common_names" => { "value" => "Sauge des bois", "how" => "edit" },
      "common_names_nl" => { "value" => "Bossalie", "how" => "take", "page" => "gbif", "url" => "https://www.gbif.org/species/1" }
    })
    assert_equal [ "reviewed", users(:bob), 0.6, [ 6, 7 ], 4 ],
                 [ @species.review_status, @species.reviewed_by, @species.height_max_m, @species.flowering_months, @species.hardiness_zone ]
    assert_equal PlantVocabulary.min_temperature_for_zone(4), @species.min_temperature_c
    assert_equal [ "sourced", "wikipedia", "What the page says of height_max_m." ], source("height_max_m", :status, :source, :excerpt)
    assert_equal [ "to_verify", "semisto" ], source("exposures", :status, :source), "the page does not say both"
    assert_equal [ "sourced", "observed" ], source("flowering_months", :status, :source)
    assert_equal [ "sourced", "web", "https://example.org/salvia" ], source("hardiness_zone", :status, :source, :url)
    assert_equal [ "sourced", "wikipedia" ], source("foliage_type", :status, :source), "confirmed, whether one stopped on it or not"
    assert_equal [ "to_verify", "terranova", "pfaf" ], source("life_cycle", :status, :source, :cross_checked_with)
    assert_equal [ "Sauge des bois", "Sauge Caradonna" ], names("fr")
    assert_equal [ "Bossalie" ], names("nl")
    assert_equal [ "sourced", "gbif" ], source("common_names_nl", :status, :source)
  end

  test "PFAF is never the source of a value, and a field takes only what it can hold" do
    [ [ "pfaf", { "height_max_m" => { "value" => 0.6, "how" => "edit", "page" => "web", "url" => "https://pfaf.org/user/Plant.aspx?LatinName=Salvia" } } ],
      [ "url", { "height_max_m" => { "value" => 0.6, "how" => "edit", "page" => "web" } } ],
      [ "value", { "height_max_m" => { "value" => "grand", "how" => "edit" } } ],
      [ "value", { "foliage_type" => { "value" => "feathers", "how" => "edit" } } ] ].each do |key, fields|
      error = assert_raises(Catalog::ReviewDecisions::Invalid) { publish("fields" => fields) }
      assert_equal key, error.key.to_s
    end
    assert @species.reload.proposed?
  end

  test "a new latin name keeps the former one as a synonym, and refuses one that is taken" do
    stub_gbif("Salvia yangii" => gbif_accepted("Salvia yangii", key: 12))
    publish("naming" => { "act" => "rename", "to" => "Salvia yangii" })
    assert_equal [ "Salvia yangii", 12, [ "Salvia nemorosa" ] ], [ @species.latin_name, @species.gbif_key, names("la") ]

    other = proposed_species("Salvia pratensis")
    error = assert_raises(Catalog::ReviewDecisions::Invalid) do
      Catalog::ReviewPublisher.new(other, reviewer: users(:bob), decisions: { "naming" => { "act" => "rename", "to" => "Salvia yangii" } }).call
    end
    assert_equal :name_taken, error.key
  end

  test "merging goes value by value" do
    target = PlantSpecies.create!(latin_name: "Salvia pratensis", height_max_m: 0.8, exposures: %w[partial-shade], strata: "herbaceous")
    maps(:ahinvaux).palette_items.create!(species: @species)
    result = publish({ "naming" => { "act" => "merge", "target_id" => target.id }, "merge" => { "exposures" => "both" } }, reload: false)
    assert_equal target, result
    target.reload
    assert_equal [ 0.8, %w[partial-shade sun], "deciduous", 5 ], [ target.height_max_m, target.exposures, target.foliage_type, target.hardiness_zone ]
    assert_equal "to_verify", target.provenance_for("exposures").status
    assert_not PlantSpecies.exists?(@species.id)
    assert maps(:ahinvaux).palette_items.exists?(species: target)

    gone = proposed_species("Salvia sclarea")
    error = assert_raises(Catalog::ReviewDecisions::Invalid) do
      Catalog::ReviewPublisher.new(gone, reviewer: users(:bob), decisions: { "naming" => { "act" => "merge", "target_id" => gone.id } }).call
    end
    assert_equal :no_target, error.key
  end

  test "the reviewer's gallery: another main photo, one left out, some to fetch" do
    first, second, third = 3.times.map { |i| photo("P#{i}.jpg", i) }
    assert_enqueued_with(job: PlantPhotoImportJob, args: [ @species.id, [ { "id" => 9, "part" => "flower" } ] ]) do
      publish("photos" => { "main" => second.id, "out" => [ third.id ], "add" => [ { "id" => 9, "part" => "flower", "url" => "https://evil.example" } ] })
    end
    assert_equal [ second, first ], @species.photos.to_a
    assert third.reload.hidden
  end

  test "a published sheet can be taken back exactly as it was, unless it changed since" do
    review = PlantReview.create!(species: @species, user: users(:bob))
    before = Catalog::ReviewSnapshot.take(@species)
    publish("fields" => { "height_max_m" => { "value" => 0.6, "how" => "take", "page" => "wikipedia_en" }, "common_names" => { "value" => "Sauge des bois", "how" => "edit" } })
    review.finish!("published", by: users(:bob), before: before.merge("version" => @species.updated_at.utc.iso8601(6)))
    assert Catalog::ReviewSnapshot.restorable?(review)

    Catalog::ReviewSnapshot.restore!(review)
    @species.reload
    assert_equal [ "proposed", nil, 1.0, [ "Sauge Caradonna" ] ], [ @species.review_status, @species.reviewed_by, @species.height_max_m, names("fr") ]
    assert_equal [ "to_verify", "terranova" ], source("height_max_m", :status, :source)
    assert_not review.reload.finished?

    publish({})
    review.finish!("published", by: users(:bob), before: before.merge("version" => @species.updated_at.utc.iso8601(6)))
    travel(1.minute) { @species.update!(growth_rate: "slow") }
    assert_not Catalog::ReviewSnapshot.restorable?(review.reload)
  end

  private
    def publish(decisions = nil, reload: true, **rest)
      result = Catalog::ReviewPublisher.new(@species, reviewer: users(:bob), decisions: decisions || rest.deep_stringify_keys).call
      @species.reload if reload
      result
    end

    def source(field, *attributes) = @species.provenance_for(field).values_at(*attributes)
    def names(language) = @species.common_names.select { _1.language == language }.map(&:name)

    def photo(title, position)
      @species.all_photos.create!(source: "wikimedia_commons", file_title: title, license: "CC0", page_url: "https://commons.wikimedia.org/x", position:)
    end
end

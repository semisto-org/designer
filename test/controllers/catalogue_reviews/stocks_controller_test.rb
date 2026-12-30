require "test_helper"
require_relative "../../test_helpers/plant_review_test_helper"

class CatalogueReviews::StocksControllerTest < ActionDispatch::IntegrationTest
  include PlantReviewTestHelper

  setup do
    @reviewer = users(:bob)
    @reviewer.update!(catalogue_reviewer: true)
    @unchecked = proposed_species("Salvia nemorosa")
    @ready = proposed_species("Ocimum kilimandscharicum", values: { "foliage_type" => "evergreen", "height_max_m" => 1.0 }, gbif_key: 8344835)
    page_says(@ready, "foliage_type", verdict: "confirmed", wikipedia_en: "evergreen")
    @doubtful = proposed_species("Salvia pratensis", values: { "plant_type" => "shrub" }, gbif_key: 1)
    page_says(@doubtful, "plant_type", verdict: "contradicted", wikipedia_en: "herbaceous")
    sign_in_as @reviewer
  end

  test "the stock says what is ready, what needs a look and who has what" do
    colleague = users(:alice)
    Catalog::ReviewLot.new(colleague).claim!(@doubtful)
    get catalogue_reviews_stock_path, headers: inertia_headers
    props = response.parsed_body["props"]
    assert_equal "catalogue_reviews/stock", response.parsed_body["component"]
    assert_equal [ [ "Ocimum kilimandscharicum", "ready" ], [ "Salvia pratensis", "attention" ], [ "Salvia nemorosa", "unchecked" ] ],
                 props["proposals"].map { _1.values_at("latinName", "state") }
    assert_equal({ "ready" => 1, "attention" => 1, "unchecked" => 1 }, props["summary"])
    assert_equal({ "mine" => false, "asking" => false, "firstName" => PlantContributors.first_name(colleague) }, props["proposals"].second["heldBy"])

    post catalogue_reviews_lot_path, params: { species_id: @doubtful.id }
    assert_redirected_to catalogue_reviews_stock_path
    post catalogue_reviews_lot_path, params: { species_id: @unchecked.id }
    assert_redirected_to catalogue_reviews_path(sheet: @unchecked.id)
    delete catalogue_reviews_lot_path
    assert_not PlantReview.held.exists?(user: @reviewer)
  end

  test "accepting the ready species in one go takes only those still ready and free" do
    held = proposed_species("Mentha suaveolens", gbif_key: 2, values_checked_at: Time.current)
    Catalog::ReviewLot.new(users(:alice)).claim!(held)
    not_shown = proposed_species("Mentha aquatica", gbif_key: 3, values_checked_at: Time.current)

    post accept_ready_catalogue_reviews_stock_path, params: { ids: [ @ready, @doubtful, @unchecked, held ].map(&:id) }
    assert_redirected_to catalogue_reviews_stock_path
    assert_match(/\A1 plante rejoint le catalogue commun\. 3 fiches ont changé/, flash[:notice])
    @ready.reload
    assert_equal [ "reviewed", @reviewer ], [ @ready.review_status, @ready.reviewed_by ]
    assert_equal [ "sourced", "wikipedia" ], @ready.provenance_for("foliage_type").values_at(:status, :source)
    assert_equal "to_verify", @ready.provenance_for("height_max_m").status, "values nobody confirmed stay to verify"
    assert [ @doubtful, @unchecked, held, not_shown ].all? { _1.reload.proposed? }
  end

  test "Jev reads the pages in the background, once the key is set" do
    with_jev_key(nil) do
      post check_catalogue_reviews_stock_path
      assert_nil @unchecked.reload.values_check_requested_at
      assert_no_enqueued_jobs(only: PlantValueCheckJob) { post catalogue_reviews_lot_path }
    end
    delete catalogue_reviews_lot_path
    with_jev_key("key") do
      assert_enqueued_jobs(1, only: PlantValueCheckJob) { post check_catalogue_reviews_stock_path }
      assert_no_enqueued_jobs(only: PlantValueCheckJob) { post check_catalogue_reviews_stock_path } # already asked
      assert_enqueued_jobs(1, only: PlantValueCheckJob) { post check_catalogue_review_path(@unchecked) }
      @unchecked.update_columns(values_check_requested_at: nil)
      assert_enqueued_jobs(1, only: PlantValueCheckJob) { post catalogue_reviews_lot_path } # the lot's unread sheet
    end
  end

  private
    def with_jev_key(value)
      previous, ENV["TYPESAFE_API_KEY"] = ENV["TYPESAFE_API_KEY"], value
      yield
    ensure
      ENV["TYPESAFE_API_KEY"] = previous
    end
end

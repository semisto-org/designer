require "test_helper"
require_relative "../../test_helpers/plant_review_test_helper"

class Catalog::ReviewLotTest < ActiveSupport::TestCase
  include PlantReviewTestHelper

  setup do
    @plants = 4.times.map { |i| proposed_species("Salvia #{%w[alba nigra rubra viridis][i]}", gbif_key: i + 1) }
    @bob, @alice = users(:bob), users(:alice)
  end

  test "two reviewers never hold the same sheet, and plants on a map come first" do
    maps(:ahinvaux).palette_items.create!(species: @plants.last)
    mine = Catalog::ReviewLot.new(@bob).take!(2)
    assert_equal [ @plants.last, @plants.first ], mine.map(&:species)
    theirs = Catalog::ReviewLot.new(@alice).take!(10)
    assert_equal @plants[1..2], theirs.map(&:species)
    assert_empty Catalog::ReviewLot.free
    assert_nil Catalog::ReviewLot.new(@alice).claim!(@plants.first)
    assert_equal mine.last, Catalog::ReviewLot.new(@bob).claim!(@plants.first), "it is already theirs"
  end

  test "a lot left for a week goes back to the others, decisions kept" do
    review = Catalog::ReviewLot.new(@bob).take!(1).sole
    review.update!(decisions: { "fields" => { "strata" => { "value" => "shrub", "how" => "edit" } } })
    travel 8.days do
      taken = Catalog::ReviewLot.new(@alice).take!(1).sole
      assert_equal [ review, @alice ], [ taken, taken.user ]
      assert_equal "shrub", taken.decisions.dig("fields", "strata", "value")
    end
  end

  test "a question leaves the lot, and its answer brings the sheet back" do
    lot = Catalog::ReviewLot.new(@bob)
    review = lot.take!(2).first
    review.ask!("Un arbuste ou un arbre ?")
    assert_not_includes Catalog::ReviewLot.new(@bob).reviews, review
    assert_empty Catalog::ReviewLot.new(@bob).questions, "one does not answer oneself"
    assert_equal [ review ], Catalog::ReviewLot.new(@alice).questions
    assert_not_includes Catalog::ReviewLot.free, review.species

    review.answer!("Un arbuste.", by: @alice)
    assert_includes Catalog::ReviewLot.new(@bob).reviews, review
    assert_empty Catalog::ReviewLot.new(@alice).questions
  end

  test "giving sheets back keeps the finished ones with their reviewer" do
    first, second = Catalog::ReviewLot.new(@bob).take!(2)
    first.species.update!(review_status: "reviewed")
    first.finish!("published", by: @bob)
    assert_equal [ first, second ], Catalog::ReviewLot.new(@bob).reviews
    Catalog::ReviewLot.new(@bob).release!
    assert_nil second.reload.user
    assert_equal @bob, first.reload.user
  end
end

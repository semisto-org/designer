require "test_helper"
require "test_helpers/mcp_test_helper"
require_relative "../test_helpers/plant_review_test_helper"

# A catalogue reviewer's AI reads what waits; it settles nothing.
class McpPlantReviewsTest < ActionDispatch::IntegrationTest
  include PlantReviewTestHelper

  setup do
    @species = proposed_species("Ocimum kilimandscharicum", names: [ "Basilic perpétuel" ], values: { "foliage_type" => "deciduous" })
    page_says(@species, "foliage_type", verdict: "contradicted", wikipedia_en: "evergreen")
    users(:bob).update!(catalogue_reviewer: true)
    @token = personal_token(users(:bob), access: "read")
  end

  test "what the person has in hand, then a sheet with what the pages say" do
    Catalog::ReviewLot.new(users(:bob)).claim!(@species)
    data, error = call_tool(@token, "get_plant_reviews", {})
    refute error, data
    sheet = data["in_hand"].sole
    assert_equal [ @species.id, "Ocimum kilimandscharicum", [ "foliage_type" ] ], sheet.values_at("id", "latin_name", "to_decide")

    data, error = call_tool(@token, "get_plant_reviews", { plant_id: @species.id })
    refute error, data
    foliage = data["fields"].find { _1["field"] == "foliage_type" }
    assert_equal [ "deciduous", "decide", "What the page says of foliage_type." ], [ foliage["value"], foliage["state"], foliage.dig("evidence", 0, "excerpt") ]
    assert_equal "proposed", @species.reload.review_status
  end

  test "is for reviewers, about species that wait" do
    message, error = call_tool(personal_token(users(:alice), access: "read"), "get_plant_reviews", {})
    assert error
    assert_match "relecteurs", message
    _, error = call_tool(@token, "get_plant_reviews", { plant_id: plant_species(:alder).id })
    assert error
  end
end

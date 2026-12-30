require "test_helper"
require_relative "../test_helpers/plant_review_test_helper"

class CatalogueReviewsControllerTest < ActionDispatch::IntegrationTest
  include PlantReviewTestHelper

  setup do
    @species = proposed_species(values: { "strata" => "herbaceous", "height_max_m" => 1.0 }, proposed_by: users(:michael))
    page_says(@species, "height_max_m", verdict: "contradicted", wikipedia_en: 0.6)
    maps(:ahinvaux).palette_items.create!(species: @species)
    @reviewer = users(:bob)
    @reviewer.update!(catalogue_reviewer: true)
  end

  test "only catalogue reviewers and admins enter" do
    sign_in_as users(:alice)
    [ [ :get, catalogue_reviews_path ], [ :post, catalogue_reviews_lot_path ], [ :post, reject_catalogue_review_path(@species) ],
      [ :get, catalogue_reviews_stock_path ], [ :get, page_catalogue_review_path(@species) ] ].each do |verb, path|
      public_send(verb, path)
      assert_response :not_found
    end
    sign_in_as User.create!(email_address: "staff@example.org", name: "Staff", admin: true)
    get catalogue_reviews_path
    assert_response :success
  end

  test "a lot shows each value next to what the pages say" do
    sign_in_as @reviewer
    assert_equal [], props["sheets"]
    assert_equal 1, props.dig("stock", "free")
    take_lot
    sheet = props["sheets"].sole
    assert_equal [ "Salvia nemorosa", "Michael", 1 ], sheet.values_at("latinName", "proposedBy", "mapsCount")
    height = sheet["fields"].find { _1["field"] == "height_max_m" }
    assert_equal [ 1.0, "decide", "terranova" ], height.values_at("value", "state", "source")
    assert_equal [ 0.6, "wikipedia_en", true, "differs" ], height["evidence"].sole.values_at("value", "page", "citable", "relation")
    assert_equal 0, props.dig("stock", "free")
  end

  test "decisions are kept as they come, and only by the one who holds the sheet" do
    take_lot
    patch catalogue_review_path(@species), params: { decisions: height(0.6) }, as: :json
    assert_response :no_content
    assert_equal 0.6, props["sheets"].sole.dig("decisions", "fields", "height_max_m", "value")
    assert_equal 1.0, @species.reload.height_max_m, "the catalogue waits for the publication"

    sign_in_as User.create!(email_address: "staff@example.org", name: "Staff", admin: true)
    post publish_catalogue_review_path(@species), params: { decisions: {} }, as: :json
    assert_response :conflict
    assert_equal I18n.t("plant_review.errors.not_held"), response.parsed_body["message"]
  end

  test "publishing opens the species to everyone, and reopening takes it back" do
    take_lot
    post publish_catalogue_review_path(@species), params: { decisions: height(0.6) }, as: :json
    assert_response :success
    assert_equal "published", response.parsed_body.dig("sheet", "outcome")
    assert_equal [ "reviewed", @reviewer, 0.6 ], [ @species.reload.review_status, @species.reviewed_by, @species.height_max_m ]
    assert @species.visible_to?(users(:alice))
    assert_equal [ "published" ], props["sheets"].map { _1["outcome"] }, "what is done stays in sight"

    post reopen_catalogue_review_path(@species), as: :json
    assert_response :success
    assert_equal [ "proposed", 1.0 ], [ @species.reload.review_status, @species.height_max_m ]
    assert_equal 0.6, response.parsed_body.dig("sheet", "decisions", "fields", "height_max_m", "value")

    post publish_catalogue_review_path(@species), params: { decisions: {} }, as: :json
    travel(1.minute) { @species.reload.update!(growth_rate: "slow") }
    post reopen_catalogue_review_path(@species), as: :json
    assert_response :conflict
  end

  test "a value that cannot be is refused with its field" do
    take_lot
    post publish_catalogue_review_path(@species), params: { decisions: height("grand") }, as: :json
    assert_response :unprocessable_entity
    assert_equal [ "value", "height_max_m" ], response.parsed_body.values_at("error", "field")
    assert @species.reload.proposed?
  end

  test "merging moves the maps to the species of the catalogue" do
    take_lot
    post publish_catalogue_review_path(@species), params: { decisions: { naming: { act: "merge", target_id: plant_species(:comfrey).id } } }, as: :json
    assert_response :success
    assert_equal [ "merged", "Salvia nemorosa" ], response.parsed_body["sheet"].values_at("outcome", "latinName")
    assert_not PlantSpecies.exists?(@species.id)
    assert_equal [ "merged" ], props["sheets"].map { _1["outcome"] }
    post reopen_catalogue_review_path(@species.id), as: :json
    assert_response :not_found
  end

  test "keeping a species off the catalogue leaves it on its maps" do
    take_lot
    post reject_catalogue_review_path(@species), as: :json
    assert_equal [ "rejected", "rejected" ], [ @species.reload.review_status, response.parsed_body.dig("sheet", "outcome") ]
    assert @species.visible_to?(users(:alice)), "a viewer of the map still sees it"
    assert_not @species.visible_to?(User.create!(email_address: "x@example.org"))
    post reopen_catalogue_review_path(@species), as: :json
    assert @species.reload.proposed?
  end

  test "a question goes to another reviewer, and comes back with its answer" do
    take_lot
    post ask_catalogue_review_path(@species), params: { question: " " }, as: :json
    assert_response :unprocessable_entity
    post ask_catalogue_review_path(@species), params: { question: "0,6 m, vraiment ?", decisions: height(0.6) }, as: :json
    assert_response :success
    assert_equal [ [], [] ], props.values_at("sheets", "questions")

    colleague = users(:alice)
    colleague.update!(catalogue_reviewer: true)
    sign_in_as colleague
    question = props["questions"].sole
    assert_equal "0,6 m, vraiment ?", question.dig("question", "text")
    assert_equal 0.6, question.dig("decisions", "fields", "height_max_m", "value")
    post answer_catalogue_review_path(@species), params: { answer: "Oui, je l'ai mesurée." }, as: :json
    assert_response :no_content
    post answer_catalogue_review_path(@species), params: { answer: "Encore" }, as: :json
    assert_response :conflict

    sign_in_as @reviewer
    assert_equal "Oui, je l'ai mesurée.", props["sheets"].sole.dig("question", "answer")
  end

  private
    def props
      get catalogue_reviews_path, headers: inertia_headers
      response.parsed_body["props"]
    end

    def take_lot
      sign_in_as @reviewer
      post catalogue_reviews_lot_path
      assert_redirected_to catalogue_reviews_path
    end

    def height(value) = { fields: { height_max_m: { value:, how: "take", page: "wikipedia_en" } } }
end

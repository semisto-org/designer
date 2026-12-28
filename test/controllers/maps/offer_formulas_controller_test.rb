require "test_helper"
require_relative "../../test_helpers/teams_test_helper"

# The formulas of an offer: added, priced on their own page, renamed,
# recommended, removed; the client document shows them side by side.
class Maps::OfferFormulasControllerTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
    @owner = users(:michael)
    @owner.update!(account_kind: "professional")
    @team = make_team("Semisto", admin: @owner, members: [ users(:bob) ])
    @map.update!(organization: @team)
    sign_in_as @owner
    patch map_offer_path(@map), params: { offer: { inputs: { scope: [ { id: "a", planting_type: "forest_garden", measure: 2_000 } ] }, lock_version: 0 } }, as: :json
    assert_response :success
  end

  test "a team adds a formula, prices it apart, recommends it and shows both to the client" do
    post map_offer_formulas_path(@map), params: { name: "Co-design" }, as: :json
    assert_response :created
    key = response.parsed_body["formula"]
    assert_equal [ "Formule 1", "Co-design" ], response.parsed_body["formulas"].map { _1["name"] }

    get map_offer_path(@map, formula: key), headers: inertia_headers
    props = response.parsed_body["props"]
    assert_equal key, props["offer"]["formula"]
    lock = props["offer"]["lockVersion"]

    patch map_offer_path(@map, formula: key), params: { offer: { inputs: { scope: [ { id: "a", planting_type: "forest_garden", measure: 5_000 } ] }, lock_version: lock } }, as: :json
    assert_response :success
    assert_equal 5_000, response.parsed_body.dig("offer", "inputs", "scope", 0, "measure")
    offer = @map.reload.offer
    assert_equal 2_000, offer.inputs["scope"].first["measure"]

    patch map_offer_formula_path(@map, key), params: { recommended: true, name: "Co-design complet" }, as: :json
    assert_response :success
    assert_equal [ false, true ], response.parsed_body["formulas"].map { _1["recommended"] }

    post map_offer_versions_path(@map), as: :json
    assert_response :created
    assert_equal 2, response.parsed_body.dig("version", "formulas").size
    get map_offer_version_path(@map, 1), headers: inertia_headers
    formulas = response.parsed_body.dig("props", "version", "formulas")
    assert_equal [ "Formule 1", "Co-design complet" ], formulas.map { _1["name"] }
    assert_operator formulas.last.dig("result", "totals", "total_tvac"), :>, formulas.first.dig("result", "totals", "total_tvac")

    get map_offer_version_path(@map, 1, format: :docx)
    assert_response :success
  end

  test "no fourth formula, and removing one goes back to a single offer" do
    post map_offer_formulas_path(@map), as: :json
    key = response.parsed_body["formula"]
    post map_offer_formulas_path(@map), as: :json
    post map_offer_formulas_path(@map), as: :json
    assert_response :unprocessable_entity

    delete map_offer_formula_path(@map, key), as: :json
    assert_response :success
    delete map_offer_formula_path(@map, response.parsed_body["formulas"].last["key"]), as: :json
    assert_equal [], response.parsed_body["formulas"]
    assert_not @map.reload.offer.multiple_formulas?
  end

  test "a guest of the map cannot touch the formulas" do
    sign_in_as users(:alice)
    post map_offer_formulas_path(@map), as: :json
    assert_response :forbidden
  end
end

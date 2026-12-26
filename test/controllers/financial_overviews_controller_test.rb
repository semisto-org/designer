require "test_helper"
require_relative "../test_helpers/billing_test_helper"
require_relative "../test_helpers/teams_test_helper"

class FinancialOverviewsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @michael = users(:michael)
    @team = make_team("Semisto", admin: @michael, members: [ users(:bob) ])
    @map = maps(:ahinvaux)
    @map.update!(organization: @team, budget_overrides: { "services" => 100_000 })
  end

  def on_plan(plan)
    original = User.instance_method(:current_plan_key)
    User.define_method(:current_plan_key) { |**| plan }
    with_billing { yield }
  ensure
    User.define_method(:current_plan_key, original)
  end

  def props = response.parsed_body["props"]

  test "every member of a team reads its page" do
    sign_in_as users(:bob)
    get "/teams/#{@team.id}/financial-overview", headers: inertia_headers
    assert_response :success
    assert_equal "Semisto", props.dig("team", "name")
    assert_equal [ @map.id ], props.dig("overview", "projects").map { _1["id"] }
    assert_equal 100_000, props.dig("overview", "totals", "leftToInvoiceCents")
  end

  test "someone outside the team does not, even a viewer of the map" do
    sign_in_as users(:alice)
    get "/teams/#{@team.id}/financial-overview"
    assert_response :not_found
  end

  test "someone who only works in teams lands on the first one's page" do
    users(:bob).update!(account_kind: "individual")
    sign_in_as users(:bob)
    get "/financial-overview"
    assert_redirected_to "/teams/#{@team.id}/financial-overview"
  end

  test "a professional has a page of their own" do
    @michael.update!(account_kind: "professional")
    sign_in_as @michael
    get "/financial-overview", headers: inertia_headers
    assert_response :success
    assert_nil props["team"]
    assert_equal [ nil, @team.id ], props["scopes"].map { _1["id"] }
  end

  test "the page needs Pro or Team, and shows nothing without" do
    sign_in_as @michael
    on_plan("yearly") do
      get "/teams/#{@team.id}/financial-overview", headers: inertia_headers
      assert_response :success
      assert_nil props["overview"]
    end
    on_plan("bureau") do
      get "/teams/#{@team.id}/financial-overview", headers: inertia_headers
      assert_not_nil props["overview"]
    end
  end

  test "a visitor signs in first" do
    get "/financial-overview"
    assert_response :redirect
  end
end

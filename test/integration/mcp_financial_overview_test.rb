require "test_helper"
require_relative "../test_helpers/mcp_test_helper"
require_relative "../test_helpers/teams_test_helper"

# The person's AI prepares the meeting from the same figures as the page.
class McpFinancialOverviewTest < ActionDispatch::IntegrationTest
  include McpTestHelper

  setup do
    @team = make_team("Semisto", admin: users(:michael), members: [ users(:bob) ])
    @map = maps(:ahinvaux)
    @map.update!(organization: @team, phase: "design", budget_overrides: { "services" => 100_000 })
    @map.project_invoices.create!(number: "2026-01", issued_on: Date.current - 40, services_cents: 40_050)
  end

  test "a member reads the team's projects in euros" do
    data, error = call_tool(personal_token(users(:bob)), "get_financial_overview", { team_id: @team.id })
    refute error, data
    assert_equal [ 599.5, 400.5, 40 ], data["totals"].values_at("left_to_invoice_eur", "unpaid_eur", "oldest_unpaid_days")
    assert_equal [ "unpaid_late", @map.id, 400.5 ], data["findings"].sole.values_at("type", "map_id", "amount_eur")
    project = data["projects"].sole
    assert_equal [ @map.id, 1_000.0, 400.5 ], project.values_at("map_id", "budget_eur", "invoiced_eur")
    assert_equal "2026-01", project["unpaid_invoices"].sole["number"]
    assert_equal 12, data["months"].size
    assert_match %r{/teams/#{@team.id}/financial-overview\z}, data["url"]
  end

  test "someone outside the team reads nothing, and a person without own projects is told to name a team" do
    _, error = call_tool(personal_token(users(:alice)), "get_financial_overview", { team_id: @team.id })
    assert error
    users(:bob).update!(account_kind: "individual")
    text, error = call_tool(personal_token(users(:bob)), "get_financial_overview", {})
    assert error
    assert_match "team_id", text.to_s
  end
end

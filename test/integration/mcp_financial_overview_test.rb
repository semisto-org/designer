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

  test "the AI dates an amount on a season step, reads the months ahead, moves it and settles it with its invoice" do
    token = personal_token(users(:bob))
    ends_on = Date.current.beginning_of_month >> 2
    data, error = call_tool(token, "create_tasks", { map_id: @map.id, tasks: [
      { title: "Pré-design", due_on: ends_on.iso8601, season_step: { kind: "design", starts_on: Date.current.iso8601, forecast: false, to_invoice_eur: 599.5 } }
    ] })
    refute error, data
    task = data["created"].sole
    assert_equal 599.5, task.dig("season_step", "to_invoice_eur")

    forecast = call_tool(token, "get_financial_overview", { team_id: @team.id }).first["forecast"]
    assert_equal [ task["id"], 599.5, ends_on.iso8601 ], forecast["steps"].sole.values_at("task_id", "amount_eur", "invoice_on")
    assert_equal 599.5, forecast["months"][2]["signed_eur"]
    assert_empty forecast["without_date"]

    data, error = call_tool(token, "update_tasks", { map_id: @map.id, tasks: [ { task_id: task["id"], to_invoice_eur: 500 } ] })
    refute error, data
    assert_equal 50_000, Task.find(task["id"]).invoice_cents

    invoice = { map_id: @map.id, number: "2027-01", issued_on: Date.current.iso8601, items_eur: { services: 500 }, season_step_id: task["id"] }
    data, error = call_tool(token, "record_client_invoices", { invoices: [ invoice ] })
    refute error, data
    assert_empty call_tool(token, "get_financial_overview", { team_id: @team.id }).first.dig("forecast", "steps")
    _, error = call_tool(token, "record_client_invoices", { invoices: [ invoice.merge(number: "2027-02") ] })
    assert error, "a step is invoiced once"
  end

  test "a viewer's AI reads the season step without its amount" do
    SeasonSteps.create!(@map, { step_kind: "design", starts_on: Date.current, due_on: Date.current + 14, invoice_cents: 90_000 }, by: users(:michael))
    data, error = call_tool(personal_token(users(:alice)), "list_tasks", { map_id: @map.id })
    refute error, data
    refute data["tasks"].sole["season_step"].key?("to_invoice_eur")
  end
end

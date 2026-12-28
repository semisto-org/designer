require "test_helper"
require_relative "../test_helpers/teams_test_helper"

# « Situation financière »: the figures of all the projects of a team, or of
# a professional's own maps, and what is worth talking about.
class FinancialOverviewTest < ActiveSupport::TestCase
  setup do
    @michael = users(:michael)
    @team = make_team("Semisto", admin: @michael, members: [ users(:bob) ])
    @map = maps(:ahinvaux)
    @map.update!(organization: @team, phase: "design")
  end

  def overview = FinancialOverview.new(@michael, team: @team)
  def project(map = @map) = overview.projects.find { _1.map.id == map.id }
  def findings(type) = overview.findings.select { _1[:type] == type }

  def team_map(name, **attributes)
    Map.create!({ name:, owner: @michael, organization: @team, phase: "design" }.merge(attributes))
  end

  def invoice(map = @map, number: SecureRandom.hex(3), issued_on: Date.current, **attributes)
    map.project_invoices.create!(number:, issued_on:, **attributes)
  end

  def work(map, minutes, phase: "design")
    map.time_entries.create!(user: @michael, worked_on: Date.current, minutes:, phase:, billable: true, bill_to: "Semisto")
  end

  def buy(map, cents, category: "plants", paid_by: "team")
    map.project_expenses.create!(user: @michael, spent_on: Date.current, label: "Achat", amount_cents: cents, category:, paid_by:)
  end

  test "the totals add up what is left to invoice and what is not paid" do
    @map.update!(budget_overrides: { "services" => 100_000 })
    invoice(services_cents: 40_000, issued_on: Date.current - 45)
    invoice(services_cents: 10_000, paid_on: Date.current)
    totals = overview.totals
    assert_equal [ 50_000, 0, 40_000, 1, 45 ], totals.values_at(:leftToInvoiceCents, :readyToInvoiceCents, :unpaidCents, :unpaidCount, :oldestUnpaidDays)
  end

  test "an invoice is late after thirty days, not before" do
    late = invoice(services_cents: 40_000, issued_on: Date.current - 31)
    invoice(services_cents: 5_000, issued_on: Date.current - 30)
    found = findings("unpaid_late").sole
    assert_equal [ @map.id, late.number, 40_000, 31, 1 ], found.values_at(:mapId, :number, :amountCents, :days, :count)
  end

  test "the fees can be invoiced once the design is over, the purchases as soon as they are made" do
    @map.update!(budget_overrides: { "services" => 100_000, "plants" => 80_000 })
    assert_empty findings("ready_to_invoice")
    buy(@map, 30_000)
    assert_equal [ 30_000, "bought" ], findings("ready_to_invoice").sole.values_at(:amountCents, :reason)
    @map.update!(phase: "implementation")
    assert_equal [ 130_000, "design_over" ], findings("ready_to_invoice").sole.values_at(:amountCents, :reason)
    @map.update!(phase: "completed")
    assert_equal [ 180_000, "completed" ], findings("ready_to_invoice").sole.values_at(:amountCents, :reason)
  end

  test "spending or invoicing beyond the budget is worth talking about, and so is working without one" do
    @map.update!(budget_overrides: { "services" => 100_000, "plants" => 20_000 })
    buy(@map, 25_000)
    invoice(services_cents: 110_000)
    assert_equal [ "plants", 5_000 ], findings("over_spent").sole.values_at(:item, :amountCents)
    assert_equal [ "services", 10_000 ], findings("over_invoiced").sole.values_at(:item, :amountCents)

    bare = team_map("Sans budget")
    work(bare, 120)
    assert_equal [ bare.id, 2.0 ], findings("no_budget").sole.values_at(:mapId, :hours)
  end

  test "an hour of design is compared once two designs are over" do
    good = team_map("Bien chiffré", phase: "implementation", budget_overrides: { "services" => 300_000 })
    slow = team_map("Trop long", phase: "implementation", budget_overrides: { "services" => 100_000 })
    3.times { work(good, 10 * 60) }
    assert_nil overview.average_hourly_cents
    5.times { work(slow, 10 * 60) }
    assert_equal 5_000, overview.average_hourly_cents
    assert_equal [ slow.id, 2_000, 5_000 ], findings("low_hourly").sole.values_at(:mapId, :hourlyCents, :averageCents)
    assert project(slow).hourly[:final]
  end

  test "a project over, invoiced and paid is done; one without follow-up keeps only its unpaid invoices" do
    @map.update!(phase: "completed", budget_overrides: { "services" => 10_000 })
    invoice(services_cents: 10_000, paid_on: Date.current)
    assert project.done?
    assert_empty overview.findings

    closed = team_map("Sans suite", closed_at: Time.current, budget_overrides: { "services" => 90_000 })
    invoice(closed, services_cents: 20_000, issued_on: Date.current - 60)
    assert_nil project(closed).left_cents
    assert_equal 0, overview.totals[:leftToInvoiceCents]
    assert_equal [ "unpaid_late" ], overview.findings.map { _1[:type] }
  end

  test "the team's own places stay out, empty projects are only named" do
    place = team_map("Pépinière", own_place: true, budget_overrides: { "services" => 90_000 })
    assert_equal [ @map.name ], overview.quiet.map(&:name)
    assert_nil project(place)
    assert_empty overview.projects
  end

  test "an offer sent waits for an answer, apart from what is left to invoice" do
    offer = Offer.build_for(@map)
    offer.save!
    version = offer.save_version!(user: @michael)
    version.update!(status: "sent", result: version.result.merge("phases" => [
      { "key" => "design", "enabled" => true, "hours_min" => 20, "prices" => { "fees" => 2_420, "expenses" => 0 }, "price_tvac" => 2_420 }
    ], "plants" => {}, "co_management" => { "enabled" => false }, "totals" => {}))
    assert_equal [ @map.id, 200_000 ], overview.pending_offers.sole.values_at(:mapId, :amountCents)
    assert_equal 0, overview.totals[:leftToInvoiceCents]
    assert_empty overview.quiet
    version.update!(status: "accepted")
    assert_empty overview.pending_offers
    assert_equal 200_000, overview.totals[:leftToInvoiceCents]
  end

  test "twelve months and the years, without what the client bought" do
    travel_to Date.new(2026, 12, 24) do
      invoice(services_cents: 40_000, issued_on: Date.new(2026, 1, 1), paid_on: Date.new(2026, 1, 20))
      invoice(services_cents: 7_000, issued_on: Date.new(2025, 12, 31))
      buy(@map, 5_000)
      buy(@map, 9_000, paid_by: "client")
      months = overview.months
      assert_equal %w[2026-01 2026-12], [ months.first[:month], months.last[:month] ]
      assert_equal [ 40_000, 0 ], months.first.values_at(:paidCents, :unpaidCents)
      assert_equal 5_000, months.last[:spentCents]
      assert_equal [ [ 2026, 40_000 ], [ 2025, 7_000 ] ], overview.years.map { _1.values_at(:year, :invoicedCents) }
    end
  end

  test "a professional reads their own maps, without the teams' ones" do
    @michael.update!(account_kind: "professional")
    own = Map.create!(name: "Chez Dupont", owner: @michael, budget_overrides: { "services" => 50_000 })
    @map.update!(budget_overrides: { "services" => 90_000 })
    work(@map, 90)
    mine = FinancialOverview.new(@michael)
    assert_equal [ own.id ], mine.projects.map { _1.map.id }
    assert_equal 90, mine.own_hours[:minutes], "the hours to invoice include the ones made for a team"
    assert_nil overview.own_hours
    assert_equal [ nil, @team.id ], FinancialOverview.scopes_for(@michael).map { _1[:id] }
  end

  def step(map = @map, cents: 100_000, starts_on: Date.current, due_on: Date.current + 40, **attributes)
    SeasonSteps.create!(map, { step_kind: "design", title: "Pré-design", starts_on:, due_on:, invoice_cents: cents, **attributes }, by: @michael)
  end

  test "a step brings its amount in the month it ends, and its payment a month later" do
    travel_to Date.new(2027, 1, 10) do
      @map.update!(budget_overrides: { "services" => 300_000 })
      step(cents: 120_000, due_on: Date.new(2027, 3, 20))
      step(cents: 50_000, title: "Offre en attente", due_on: Date.new(2027, 3, 5), forecast: true)
      forecast = overview.forecast
      assert_equal %w[2027-01 2027-02 2027-03 2027-04 2027-05 2027-06], forecast.months.pluck(:month)
      march, april = forecast.months.values_at(2, 3)
      assert_equal [ 120_000, 50_000, 0 ], march.values_at(:signedCents, :pencilledCents, :receivedSignedCents)
      assert_equal [ 0, 120_000, 50_000 ], april.values_at(:signedCents, :receivedSignedCents, :receivedPencilledCents)
      assert_equal [ 120_000, 50_000, 0 ], forecast.totals.values_at(:signedCents, :pencilledCents, :laterCents)
      # What no step dates yet: 3 000 € of budget, 1 200 € planned.
      assert_equal [ @map.id, 180_000 ], forecast.undated.sole.values_at(:mapId, :amountCents)
    end
  end

  test "moving a step moves its money, and beyond six months it waits under « plus tard »" do
    planned = step(due_on: Date.current + 10)
    assert_equal 100_000, overview.forecast.totals[:signedCents]
    planned.update!(due_on: Date.current + 300)
    assert_equal [ 0, 100_000 ], overview.forecast.totals.values_at(:signedCents, :laterCents)
  end

  test "an invoice sent and not paid is expected a month after it left, or now when it is late" do
    travel_to Date.new(2027, 1, 10) do
      invoice(services_cents: 40_000, issued_on: Date.new(2026, 11, 1))
      invoice(services_cents: 10_000, issued_on: Date.new(2027, 1, 8))
      assert_equal [ 40_000, 10_000 ], overview.forecast.months.first(2).pluck(:receivedSentCents)
    end
  end

  test "a step past its end is worth talking about; finished, it can be invoiced" do
    @map.update!(budget_overrides: { "services" => 300_000 })
    late = step(cents: 120_000, starts_on: Date.current - 40, due_on: Date.current - 5)
    assert_equal [ 120_000, "Pré-design", 5, late.id ], findings("step_late").sole.values_at(:amountCents, :title, :days, :stepId)
    assert overview.forecast.entries.sole[:late]
    late.update!(completed_at: Time.current)
    assert_empty findings("step_late")
    assert_equal [ 120_000, "step_done" ], findings("ready_to_invoice").sole.values_at(:amountCents, :reason)
    # Pencilled in and past: it waits for new dates, and brings nothing.
    late.update!(completed_at: nil, forecast: true)
    assert_empty overview.forecast.entries
  end

  test "an invoiced step leaves the forecast, named on the invoice or not" do
    @map.update!(budget_overrides: { "services" => 300_000 })
    first = step(cents: 100_000, due_on: Date.current + 5)
    step(cents: 200_000, title: "Design", due_on: Date.current + 60)
    SeasonSteps::Invoicing.settle(@map, first.id, invoice(services_cents: 90_000))
    assert_equal [ "Design" ], overview.forecast.entries.pluck(:title)
    first.reload.update!(project_invoice: nil)
    # Nothing links them: the steps plan 900 € more than what is left.
    assert_equal [ 10_000, 200_000 ], overview.forecast.entries.pluck(:amountCents)
  end

  test "a project without follow-up brings nothing, one on hold is not asked for a date" do
    @map.update!(budget_overrides: { "services" => 300_000 }, on_hold_since: Date.current)
    assert_empty overview.forecast.undated
    step
    @map.update!(closed_at: Time.current, closed_reason: MapBoard::CLOSED_REASONS.first)
    assert_empty overview.forecast.entries
  end
end

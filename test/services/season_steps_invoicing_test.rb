require "test_helper"
require_relative "../test_helpers/teams_test_helper"

# « À facturer à la fin » of a season step: the amounts proposed from what
# the budget has left, and the invoice that settles a step.
class SeasonStepsInvoicingTest < ActiveSupport::TestCase
  setup do
    @michael = users(:michael)
    @map = maps(:ahinvaux)
    @map.update!(organization: make_team("Semisto", admin: @michael))
  end

  def save_offer(status)
    offer = Offer.build_for(@map)
    offer.save!
    version = offer.save_version!(user: @michael)
    version.update!(status:, result: version.result.merge(
      "phases" => [
        { "key" => "pre_design", "enabled" => true, "prices" => { "fees" => 1_210, "expenses" => 121 }, "price_tvac" => 1_331 },
        { "key" => "design", "enabled" => true, "prices" => { "fees" => 2_420, "expenses" => 0 }, "price_tvac" => 2_420 },
        { "key" => "implementation", "enabled" => true, "prices" => { "fees" => 968, "expenses" => 242 }, "price_tvac" => 1_210 }
      ],
      "plants" => { "plants_base" => 2_000.0, "supplies_base" => 300.0, "count_base" => 200 },
      "co_management" => { "enabled" => false }, "totals" => { "planting_included" => true }
    ))
  end

  def step(**attributes)
    SeasonSteps.create!(@map, { step_kind: "design", starts_on: Date.current, due_on: Date.current + 30 }.merge(attributes), by: @michael)
  end

  def suggestions(kind = "design", **options) = SeasonSteps::Invoicing.new(@map, **options).suggestions(kind).to_h { [ _1[:key], _1[:cents] ] }

  test "a design step proposes the balance of the pre-design, then of the design" do
    save_offer("accepted")
    assert_equal({ "pre_design" => 110_000, "design" => 200_000, "rest" => 310_000 }, suggestions)
    # The deposit counts on the pre-design first: what is left is its balance.
    @map.project_invoices.create!(number: "1", issued_on: Date.current, services_cents: 50_000)
    assert_equal({ "pre_design" => 60_000, "design" => 200_000, "rest" => 260_000 }, suggestions)
    assert_equal({ "plants" => 200_000, "implementation" => 130_000, "rest" => 330_000 }, suggestions("plant"))
  end

  test "what another step already plans is not proposed again, its own amount is" do
    save_offer("accepted")
    first = step(invoice_cents: 110_000)
    assert_equal({ "design" => 200_000 }, suggestions)
    assert_equal 110_000, suggestions(step: first)["pre_design"]
  end

  test "an offer sent and not signed proposes its amounts too, and a budget set by hand gives one" do
    save_offer("sent")
    assert_equal 110_000, suggestions["pre_design"]
    @map.update!(budget_overrides: { "services" => 90_000 })
    @map.offer.versions.update_all(status: "declined")
    assert_equal({ "design" => 90_000 }, suggestions)
  end

  test "the invoice form gets each step's amount split over the items with room for it" do
    save_offer("accepted")
    step(invoice_cents: 305_000)
    step(step_kind: "plant", invoice_cents: 400_000)
    design, plant = SeasonSteps::Invoicing.new(@map).steps_json
    assert_equal({ "services" => 300_000, "expenses" => 5_000 }, design[:items])
    assert_equal({ "plants" => 200_000, "implementation" => 200_000 }, plant[:items])
  end

  test "an amount belongs to a season step only, and comes back when its invoice is deleted" do
    refute @map.task_lists.create!(name: "Chantier").tasks.new(title: "Broyat", invoice_cents: 100).valid?
    refute step.tap { _1.invoice_cents = 0 }.valid?
    planned = step(invoice_cents: 110_000)
    invoice = @map.project_invoices.create!(number: "1", issued_on: Date.current, services_cents: 110_000)
    assert_equal planned, SeasonSteps::Invoicing.settle(@map, planned.id, invoice)
    assert_nil SeasonSteps::Invoicing.settle(@map, planned.id, invoice), "settled once"
    invoice.destroy!
    assert_includes @map.tasks.to_invoice, planned
  end
end

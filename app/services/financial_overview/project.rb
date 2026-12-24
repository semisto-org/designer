class FinancialOverview
  # One project on « Situation financière »: its budget (ProjectBudget), what
  # can be invoiced already, what an hour of design is worth, and what is
  # worth talking about.
  class Project
    # The findings, the most pressing first.
    FINDINGS = %w[unpaid_late ready_to_invoice step_late over_spent over_hours over_invoiced no_budget near_envelope low_hourly plants_left].freeze
    # An invoice without a payment is worth a call after a month.
    LATE_DAYS = 30
    # Under this, « tu peux déjà facturer » is noise.
    READY_FLOOR_CENTS = 5_000
    NEAR_ENVELOPE = 0.8
    LOW_HOURLY = 0.7
    # From this phase on, all that is left of the item can be invoiced;
    # before, only what was bought for it.
    FINISHED_FROM = { "services" => "implementation", "expenses" => "implementation", "plants" => "co_management", "implementation" => "completed" }.freeze

    attr_reader :map, :today

    # `steps`: the season steps with an amount not invoiced yet (Task.to_invoice).
    def initialize(map, invoices:, expenses:, entries:, version:, today:, steps: [])
      @map = map
      @steps = steps.sort_by { [ _1.due_on, _1.id ] }
      @invoices = invoices
      @entries = entries
      @expenses = expenses
      @today = today
      @budget = ProjectBudget.new(map, invoices:, expenses:, entries:, version:)
    end

    def items = @budget.items
    def budget_totals = @totals ||= @budget.totals

    # The team board's phase. A map outside a team has none: it is over once
    # archived, being planted once hours or plants were noted for it.
    def phase
      @phase ||=
        if map.archived? then "completed"
        elsif map.organization_id then map.board_phase
        elsif @entries.any? { _1.phase == "implementation" } || @expenses.any? { ProjectBudget.item_for_expense(_1) == "plants" } then "implementation"
        else "design"
        end
    end

    # Nothing budgeted, invoiced, bought, worked nor signed.
    def blank? = @steps.all?(&:forecast) && @invoices.empty? && @entries.empty? && @expenses.empty? && budget_totals[:budgetCents].to_i.zero?

    # Over, with nothing left to invoice nor to be paid.
    def done? = (map.closed? || phase == "completed") && unpaid.empty? && left_cents.to_i.zero?

    # What the budget has not invoiced yet; a project without follow-up will not invoice it.
    def left_cents = map.closed? ? nil : budget_totals[:leftToInvoiceCents]

    def unpaid = @unpaid ||= @invoices.reject(&:paid?)
    def spent_cents = items.sum { _1[:spentCents].to_i }
    def hours = (@entries.sum(&:minutes) / 60.0).round(2)

    # What can be invoiced today, never beyond what is left of the project:
    # what the phase and the purchases say, or the steps already finished.
    def ready_cents
      return finished_cents if left_cents.nil?
      [ [ items.sum { ready_for(_1) }, finished_cents ].max, left_cents ].min
    end

    # The season steps still to invoice, with their amount, the earliest
    # first. An invoice recorded without naming its step is taken off the
    # earliest ones when the steps plan more than the budget has left.
    def planned
      @planned ||= if map.closed?
        []
      else
        signed, pencilled = @steps.partition { !_1.forecast }
        extra = left_cents ? [ signed.sum(&:invoice_cents) - left_cents, unnamed_invoices_cents ].min.clamp(0..) : 0
        signed.filter_map do |step|
          off = [ extra, step.invoice_cents ].min
          extra -= off
          [ step, step.invoice_cents - off ] if step.invoice_cents > off
        end + pencilled.map { [ _1, _1.invoice_cents ] }
      end
    end

    # Left to invoice on a project under way, neither planned by a step nor
    # already invoiceable: money without a date.
    def undated_cents
      return 0 if left_cents.nil? || map.on_hold? || map.archived?
      waiting = signed_steps.reject { |step, _| step.done? }.sum { |_, cents| cents }
      (left_cents - ready_cents - waiting).clamp(0..)
    end

    def services = items.first
    def design_hours = services[:hours][:done]
    # The fees agreed, or invoiced when no budget was set.
    def fees_cents = services[:budgetCents] || services[:invoicedCents]

    # What an hour of design is worth so far: it only stops falling once the
    # design is over (`final`).
    def hourly
      return nil unless design_hours.positive? && fees_cents.positive?
      { cents: (fees_cents / design_hours).round, final: !map.closed? && reached?("implementation") }
    end

    def findings(average_hourly_cents: nil)
      return [] if done?
      list = [ unpaid_finding ]
      list += [ ready_finding, step_late_finding, *item_findings, no_budget_finding, hourly_finding(average_hourly_cents), plants_finding ] unless map.closed?
      list.compact.map { { mapId: map.id, name: map.name, **_1 } }
    end

    def as_json(*)
      {
        id: map.id, name: map.name, phase:, closed: map.closed?, archived: map.archived?, onHold: map.on_hold?, done: done?,
        lead: map.lead && { id: map.lead.id, name: map.lead.display_name },
        items:, budgetCents: budget_totals[:budgetCents], invoicedCents: budget_totals[:invoicedCents],
        paidCents: budget_totals[:paidCents], unpaidCents: budget_totals[:unpaidCents],
        leftToInvoiceCents: left_cents, readyToInvoiceCents: ready_cents,
        spentCents: spent_cents, hours:, hourly:,
        unpaidInvoices: unpaid.map { { id: _1.id, number: _1.number, issuedOn: _1.issued_on.iso8601, amountCents: _1.amount_cents, days: days_since(_1) } }
      }
    end

    private
      def reached?(key) = MapBoard::PHASES.index(phase) >= MapBoard::PHASES.index(key)
      def days_since(invoice) = [ (today - invoice.issued_on).to_i, 0 ].max

      def signed_steps = planned.reject { |step, _| step.forecast }
      def finished_cents = signed_steps.select { |step, _| step.done? }.sum { |_, cents| cents }
      def unnamed_invoices_cents = @invoices.reject { _1.season_steps.any? }.sum(&:amount_cents)

      def ready_for(item)
        left = item[:leftToInvoiceCents].to_i
        return left if reached?(FINISHED_FROM.fetch(item[:key]))
        (item[:spentCents].to_i - item[:invoicedCents]).clamp(0, left)
      end

      def unpaid_finding
        late = unpaid.select { days_since(_1) > LATE_DAYS }
        return if late.empty?
        { type: "unpaid_late", amountCents: late.sum(&:amount_cents), days: late.map { days_since(_1) }.max, count: late.size, number: late.min_by(&:issued_on).number }
      end

      def ready_finding
        return if ready_cents < READY_FLOOR_CENTS
        reason = reached?("completed") ? "completed" : (reached?("implementation") && services[:leftToInvoiceCents].to_i.positive? ? "design_over" : (finished_cents.positive? ? "step_done" : "bought"))
        { type: "ready_to_invoice", amountCents: ready_cents, reason: }
      end

      # The end of a step has passed and its amount waits: invoice it, or
      # give the step a new date.
      def step_late_finding
        late = signed_steps.select { |step, _| !step.done? && step.due_on < today }
        return if late.empty?
        step = late.first.first
        { type: "step_late", amountCents: late.sum { |_, cents| cents }, count: late.size, title: step.title, stepId: step.id, days: (today - step.due_on).to_i }
      end

      def item_findings
        items.flat_map do |item|
          budget = item[:budgetCents]
          done, envelope = item[:hours]&.values_at(:done, :envelope)
          [
            ({ type: "over_spent", item: item[:key], amountCents: item[:spentCents] - budget } if budget && item[:spentCents].to_i > budget),
            ({ type: "over_hours", item: item[:key], hours: (done - envelope).round(2) } if envelope && done > envelope),
            ({ type: "over_invoiced", item: item[:key], amountCents: item[:invoicedCents] - budget } if item[:status] == "over"),
            ({ type: "near_envelope", item: item[:key], pct: (done * 100 / envelope).round, hours: (envelope - done).round(2) } if envelope && done <= envelope && done >= envelope * NEAR_ENVELOPE && !finished?(item))
          ]
        end
      end

      def finished?(item) = reached?(FINISHED_FROM.fetch(item[:key]))

      def no_budget_finding
        { type: "no_budget", hours:, amountCents: spent_cents } if budget_totals[:budgetCents].nil?
      end

      def hourly_finding(average)
        return unless average && hourly&.dig(:final) && hourly[:cents] < average * LOW_HOURLY
        { type: "low_hourly", hourlyCents: hourly[:cents], averageCents: average, hours: design_hours }
      end

      # The one that sends people outside: plants paid for and not in the ground.
      def plants_finding
        left = items.find { _1[:key] == "plants" }[:plantsLeft]
        return unless phase == "implementation" && left && left[:cents] >= READY_FLOOR_CENTS
        { type: "plants_left", amountCents: left[:cents], count: left[:count] }
      end
  end
end

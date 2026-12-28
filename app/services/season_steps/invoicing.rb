module SeasonSteps
  # « À facturer à la fin »: the amount a season step brings in when it
  # ends (tasks.invoice_cents, before VAT). The end of the pre-design says
  # both when its balance is invoiced and when someone is free again
  # (Michael, 2026-12-24); « Situation financière » reads these amounts to
  # foresee the months to come (FinancialOverview::Forecast).
  #
  # This proposes amounts from what the budget has left, so a person rarely
  # types one: the balance of the pre-design, of the design, the plants, the
  # work. What other steps already plan is taken off, so nothing is counted
  # twice. For the project's team only, never its client.
  class Invoicing
    GROUPS = { "design" => %w[services expenses], "works" => %w[plants implementation] }.freeze
    # The item that takes what the budget has no room for.
    MAIN_ITEM = { "design" => "services", "works" => "implementation" }.freeze

    def self.for?(map, user) = !map.own_place && TimeEntry.usable_by?(map, user)
    def self.group_of(kind) = kind == "design" ? "design" : "works"

    # `invoice` covers the amount of this step, which leaves the forecast.
    # Returns the step, nil when it is not one waiting for its invoice.
    def self.settle(map, step_id, invoice)
      return if step_id.blank?
      map.tasks.to_invoice.find_by(id: step_id)&.tap { _1.update!(project_invoice: invoice) }
    end

    def initialize(map, step: nil)
      @map = map
      @step = step
    end

    def as_json(*)
      {
        amountCents: @step&.invoice_cents, invoiceNumber: @step&.project_invoice&.number,
        suggestions: Task::STEP_KINDS.index_with { suggestions(_1) }
      }
    end

    # The amounts a step of this kind could take, the likeliest first.
    def suggestions(kind)
      parts = kind == "design" ? design_parts : works_parts
      list = left_after(parts, planned(self.class.group_of(kind))).select { |_, cents| cents.positive? }
      list = list.map { |key, cents| { key:, cents: } }
      list.size > 1 ? [ *list, { key: "rest", cents: list.sum { _1[:cents] } } ] : list
    end

    # The steps waiting for their invoice, for the invoice form: each with
    # its amount split over the budget's items, as far as they have room.
    def steps_json
      waiting.sort_by { [ _1.due_on, _1.id ] }.map do |step|
        { id: step.id, title: step.title, kind: step.step_kind, dueOn: step.due_on.iso8601, done: step.done?,
          amountCents: step.invoice_cents, items: split(step) }
      end
    end

    private
      # The accepted offer, or while none is, the last one sent: its amounts
      # are what a forecast step would bring.
      def budget
        @budget ||= ProjectBudget.new(@map, version: TimeEntry::Envelopes.accepted_version(@map) || sent_version)
      end

      def sent_version = @map.offer&.versions&.where(status: "sent")&.reorder(number: :desc)&.first

      def left(key) = budget.items.find { _1[:key] == key }[:leftToInvoiceCents].to_i
      def invoiced(key) = budget.items.find { _1[:key] == key }[:invoicedCents]

      # What was invoiced so far settled the pre-design first. Without an
      # offer (a budget set by hand), the design is one amount.
      def design_parts
        phases = budget.design_phases_cents
        return { "design" => left("services") + left("expenses") } unless phases
        left_after(phases, invoiced("services") + invoiced("expenses"))
      end

      def works_parts = { "plants" => left("plants"), "implementation" => left("implementation") }

      def left_after(parts, taken)
        parts.to_h do |key, cents|
          off = [ cents, taken ].min
          taken -= off
          [ key, cents - off ]
        end
      end

      def waiting = @waiting ||= @map.tasks.to_invoice.to_a

      def planned(group)
        waiting.reject { _1.id == @step&.id }.select { self.class.group_of(_1.step_kind) == group }.sum(&:invoice_cents)
      end

      def split(step)
        group = self.class.group_of(step.step_kind)
        rest = step.invoice_cents
        items = GROUPS[group].index_with do |key|
          part = [ left(key), rest ].min
          rest -= part
          part
        end
        items[MAIN_ITEM[group]] += rest
        items.select { |_, cents| cents.positive? }
      end
  end
end

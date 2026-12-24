class FinancialOverview
  # « Les rentrées à venir »: what the next six months should bring in, read
  # from the season steps (« La saison qui vient »): each carries the amount
  # to invoice when it ends (SeasonSteps::Invoicing), so moving a step moves
  # its money. Two readings of the same amounts: the month of the invoice,
  # and the month its payment is likely to arrive.
  #
  # Steps still pencilled in (« prévisionnel », an offer not signed yet) are
  # counted apart, never added to the signed ones.
  class Forecast
    MONTHS = 6
    # An invoice is paid about a month after it leaves.
    PAYMENT_DAYS = 30

    attr_reader :projects, :today

    def initialize(projects, today:)
      @projects = projects
      @today = today
    end

    def entries
      @entries ||= projects.flat_map { |project| project.planned.map { |step, cents| entry(project, step, cents) } }
                           .compact.sort_by { [ _1[:invoiceOn], _1[:name].downcase, _1[:stepId] ] }
    end

    def months
      first = today.beginning_of_month
      (0...MONTHS).map do |i|
        key = month_key(first >> i)
        invoiced = entries.select { month_key(_1[:invoiceOn]) == key }
        received = entries.select { month_key(_1[:paymentOn]) == key }
        {
          month: key,
          signedCents: signed(invoiced), pencilledCents: pencilled(invoiced),
          receivedSentCents: sent_payments.sum { |on, cents| month_key(on) == key ? cents : 0 },
          receivedSignedCents: signed(received), receivedPencilledCents: pencilled(received)
        }
      end
    end

    # Projects under way with money left to invoice that no step dates yet:
    # neither planned nor already invoiceable.
    def undated
      projects.filter_map do |project|
        cents = project.undated_cents
        { mapId: project.map.id, name: project.map.name, amountCents: cents } if cents >= Project::READY_FLOOR_CENTS
      end.sort_by { -_1[:amountCents] }
    end

    def totals
      soon, later = entries.partition { _1[:invoiceOn] < horizon }
      { signedCents: signed(soon), pencilledCents: pencilled(soon), laterCents: signed(later), laterPencilledCents: pencilled(later) }
    end

    def as_json(*)
      {
        paymentDays: PAYMENT_DAYS, months:, totals:, undated:,
        entries: entries.map { _1.merge(invoiceOn: _1[:invoiceOn].iso8601, paymentOn: _1[:paymentOn].iso8601) }
      }
    end

    private
      def horizon = today.beginning_of_month >> MONTHS
      def month_key(date) = date.strftime("%Y-%m")
      def signed(list) = list.reject { _1[:pencilled] }.sum { _1[:amountCents] }
      def pencilled(list) = list.select { _1[:pencilled] }.sum { _1[:amountCents] }

      # A signed step whose end has passed is invoiced today at the earliest;
      # a pencilled one that has passed waits for new dates.
      def entry(project, step, cents)
        return if step.forecast && step.due_on < today
        invoice_on = step.done? ? today : [ step.due_on, today ].max
        {
          stepId: step.id, mapId: project.map.id, name: project.map.name, title: step.title, kind: step.step_kind,
          endsOn: step.due_on.iso8601, done: step.done?, late: !step.done? && step.due_on < today, pencilled: step.forecast,
          amountCents: cents, invoiceOn: invoice_on, paymentOn: invoice_on + PAYMENT_DAYS
        }
      end

      # The invoices already sent: paid a month after, or any day now.
      def sent_payments
        @sent_payments ||= projects.flat_map(&:unpaid).map { [ [ _1.issued_on + PAYMENT_DAYS, today ].max, _1.amount_cents ] }
      end
  end
end

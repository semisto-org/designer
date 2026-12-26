# « Situation financière »: where every project of a team, or of a freelance
# designer, stands with its money, on one page read at a team meeting or
# alone (Michael, 2026-12-24). It adds nothing to note: it reads each
# project's budget (ProjectBudget: the accepted offer or the figures set by
# hand), the invoices recorded, the expenses and the hours, all before VAT.
#
# Scope: a team's maps, for any of its members (they already read each
# project's « Temps et dépenses »), or the maps a professional owns outside
# any team. The team's own places have no client and stay out, and so does
# a map whose plan has no « Temps et dépenses » (Pro and Team only).
# Archived maps count: their invoices belong to the year.
#
# It looks ahead too (Forecast): the amounts carried by the season steps say
# what the next six months should bring in.
#
# Not accounting: no ledger, no salary.
class FinancialOverview
  MONTHS = 12

  # What a person may look at: their own projects (a professional account),
  # then each of their teams. `id` is nil for their own.
  def self.scopes_for(user)
    own = user.professional? ? [ { id: nil, name: nil } ] : []
    own + user.organizations.sort_by { [ _1.name.downcase, _1.id ] }.map { { id: _1.id, name: _1.name } }
  end

  attr_reader :user, :team, :today

  def initialize(user, team: nil, today: Date.current)
    @user = user
    @team = team
    @today = today
  end

  # Pro and Team: at least one of these projects is on such a plan, or the
  # next one would be.
  def available?
    maps.any? || (team ? Billing::Scope.for_new_map(user, team:) : Billing::Scope.own(user)).entitlements.offers?
  end

  # The projects with a figure to show, the ones that need attention first.
  def projects
    @projects ||= all.reject(&:blank?).sort_by { [ _1.done? ? 1 : 0, -_1.left_cents.to_i, _1.map.name.downcase ] }
  end

  # The followed projects with nothing noted yet, and no offer waiting.
  def quiet
    all.select { _1.blank? && !_1.done? && !pending_versions.key?(_1.map.id) }.map(&:map).sort_by { _1.name.downcase }
  end

  # « À regarder »: what to talk about, the most pressing first.
  def findings
    @findings ||= projects.flat_map { |project| project.findings(average_hourly_cents:) }
                          .sort_by { [ Project::FINDINGS.index(_1[:type]), -_1[:amountCents].to_i, -_1[:hours].to_f, _1[:mapId] ] }
  end

  def totals
    unpaid = projects.flat_map(&:unpaid)
    {
      leftToInvoiceCents: projects.sum { _1.left_cents.to_i },
      readyToInvoiceCents: projects.sum(&:ready_cents),
      unpaidCents: unpaid.sum(&:amount_cents), unpaidCount: unpaid.size,
      oldestUnpaidDays: unpaid.map { (today - _1.issued_on).to_i }.max,
      pendingOffersCents: pending_offers.sum { _1[:amountCents].to_i }, pendingOffersCount: pending_offers.size,
      averageHourlyCents: average_hourly_cents
    }
  end

  # What an hour of design brought on the projects whose design is over: all
  # their fees over all their hours. nil under two projects, where an
  # average says nothing.
  def average_hourly_cents
    return @average_hourly_cents if defined?(@average_hourly_cents)
    settled = projects.select { _1.hourly&.dig(:final) }
    hours = settled.sum(&:design_hours)
    @average_hourly_cents = settled.size > 1 && hours.positive? ? (settled.sum(&:fees_cents) / hours).round : nil
  end

  # Offers sent and not answered: money that may come, never added to the rest.
  def pending_offers
    @pending_offers ||= maps.filter_map do |map|
      version = pending_versions[map.id]
      next unless version
      amount = ProjectBudget.new(map, invoices: [], expenses: [], entries: [], version:).totals[:budgetCents]
      { mapId: map.id, name: map.name, version: version.label, savedOn: version.created_at.to_date.iso8601, amountCents: amount }
    end.sort_by { -_1[:amountCents].to_i }
  end

  # What the next six months should bring in, from the season steps. Reads
  # every map, a project with nothing but a pencilled step included.
  def forecast = @forecast ||= Forecast.new(all, today:)

  # The last twelve months, this one included: invoiced (paid or not) by the
  # date of the invoice, and bought by the date of the expense.
  def months
    first = today.beginning_of_month << (MONTHS - 1)
    (0...MONTHS).map do |i|
      month = first >> i
      billed = invoices.select { month.all_month.cover?(_1.issued_on) }
      {
        month: month.strftime("%Y-%m"),
        paidCents: billed.select(&:paid?).sum(&:amount_cents), unpaidCents: billed.reject(&:paid?).sum(&:amount_cents),
        spentCents: purchases.select { month.all_month.cover?(_1.spent_on) }.sum(&:amount_cents)
      }
    end
  end

  # Calendar years with something in them, this one always, the latest first.
  def years
    list = [ today.year, *invoices.map { _1.issued_on.year }, *purchases.map { _1.spent_on.year }, *entries.map { _1.worked_on.year } ].uniq
    list.sort.reverse.map do |year|
      {
        year:, invoicedCents: invoices.select { _1.issued_on.year == year }.sum(&:amount_cents),
        spentCents: purchases.select { _1.spent_on.year == year }.sum(&:amount_cents),
        hours: (entries.select { _1.worked_on.year == year }.sum(&:minutes) / 60.0).round(1)
      }
    end
  end

  # A freelance designer's other side: the hours they noted anywhere (their
  # teams' projects included) and have not invoiced yet (« Mes heures »).
  def own_hours
    return nil if team
    minutes, km, recipients = user.time_entries.to_invoice.pick(Arel.sql("COALESCE(SUM(minutes), 0)"), Arel.sql("COALESCE(SUM(trip_km), 0)"), Arel.sql("COUNT(DISTINCT COALESCE(bill_to, ''))"))
    minutes.to_i.positive? ? { minutes: minutes.to_i, km: km.to_f.round(1), recipients: recipients.to_i } : nil
  end

  def as_json(*)
    {
      today: today.iso8601, totals:, findings:, projects: projects.map(&:as_json),
      quiet: quiet.map { { id: _1.id, name: _1.name } }, pendingOffers: pending_offers, forecast: forecast.as_json, months:, years:, ownHours: own_hours
    }
  end

  private
    def maps
      @maps ||= begin
        scope = team ? team.maps : (user.professional? ? Map.where(owner_id: user.id, organization_id: nil) : Map.none)
        plans = {}
        scope.where(own_place: false).includes(:owner, :lead, organization: :billing_user).order(:name, :id).to_a.select do |map|
          # The plan is the payer's: one look per owner, never per map.
          plans.fetch(map.owner_id) { plans[map.owner_id] = TimeEntry.enabled_for?(map) }
        end
      end
    end

    def ids = @ids ||= maps.map(&:id)

    def all
      @all ||= begin
        by_map = [ invoices, expenses, entries ].map { |list| list.group_by(&:map_id) }
        maps.map do |map|
          invoiced, spent, worked = by_map.map { _1.fetch(map.id, []) }
          Project.new(map, invoices: invoiced, expenses: spent, entries: worked, version: accepted_versions[map.id], today:,
                           steps: steps.fetch(map.id, []))
        end
      end
    end

    def steps = @steps ||= Task.to_invoice.where(map_id: ids).group_by(&:map_id)
    def invoices = @invoices ||= ProjectInvoice.where(map_id: ids).includes(:season_steps).chronological.to_a
    def expenses = @expenses ||= ProjectExpense.where(map_id: ids).to_a
    # What the client bought themselves is not the team's money.
    def purchases = @purchases ||= expenses.reject { _1.paid_by == "client" }
    def entries = @entries ||= TimeEntry.where(map_id: ids).select(:id, :map_id, :worked_on, :minutes, :phase, :trip_km).to_a

    def accepted_versions = @accepted_versions ||= last_versions("accepted")

    # The last version sent, on a project still followed that has neither an
    # accepted one nor a budget set by hand.
    def pending_versions
      @pending_versions ||= begin
        open = maps.reject { _1.closed? || _1.archived? || _1.budget_overrides.present? || accepted_versions.key?(_1.id) }.map(&:id)
        last_versions("sent").slice(*open)
      end
    end

    def last_versions(status)
      OfferVersion.joins(:offer).where(offers: { map_id: ids }, status:)
                  .order(:number).select("offer_versions.*, offers.map_id AS overview_map_id").index_by(&:overview_map_id)
    end
end

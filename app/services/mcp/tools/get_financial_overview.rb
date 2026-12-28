module Mcp
  module Tools
    # « Situation financière »: every project's money at once, for one of the
    # person's teams (team_id) or their own projects as a professional
    # (FinancialOverview), to prepare a team meeting or take stock alone. The
    # detail of one project stays in get_project_budget. Before VAT, in
    # euros. Not accounting.
    class GetFinancialOverview < Base
      arguments(properties: { team_id: { type: "integer", minimum: 1, description: :overview_team_id } })
      hints

      def perform(team_id: nil)
        scopes = FinancialOverview.scopes_for(user)
        team = Organization.find_by(id: team_id) if team_id
        raise ToolError, t("errors.team_not_found", id: team_id) if team_id && !team&.membership_for(user)
        raise ToolError, t("errors.overview_needs_team") if team.nil? && scopes.none? { _1[:id].nil? }
        overview = FinancialOverview.new(user, team:)
        raise ToolError, t("errors.overview_plan") unless overview.available?
        {
          team: team && { id: team.id, name: team.name },
          other_teams: scopes.select { _1[:id] && _1[:id] != team&.id },
          totals: in_euros(overview.totals), findings: overview.findings.map { in_euros(_1) },
          projects: overview.projects.map { project_json(_1.as_json) },
          projects_without_figures: overview.quiet.map { { map_id: _1.id, name: _1.name } },
          pending_offers: overview.pending_offers.map { in_euros(_1) },
          forecast: forecast_json(overview.forecast),
          months: overview.months.map { in_euros(_1) }, years: overview.years.map { in_euros(_1) },
          own_hours_to_invoice: overview.own_hours && { hours: (overview.own_hours[:minutes] / 60.0).round(2), km: overview.own_hours[:km] },
          url: "#{origin}#{team ? "/teams/#{team.id}" : ""}/financial-overview"
        }.compact
      end

      private
        # The page's figures, cents turned into euros: leftToInvoiceCents → left_to_invoice_eur.
        def in_euros(hash)
          hash.to_h do |key, value|
            name = key.to_s.underscore
            name.end_with?("_cents") ? [ name.sub(/_cents\z/, "_eur").to_sym, GetProjectBudget.euros(value) ] : [ name.to_sym, value ]
          end.compact
        end

        # « Les rentrées à venir »: signed and pencilled amounts side by side.
        def forecast_json(forecast)
          {
            payment_days: FinancialOverview::Forecast::PAYMENT_DAYS, totals: in_euros(forecast.totals),
            months: forecast.months.map { in_euros(_1) },
            steps: forecast.entries.map do |entry|
              in_euros(entry.except(:stepId, :invoiceOn, :paymentOn)).merge(
                task_id: entry[:stepId], invoice_on: entry[:invoiceOn].iso8601, payment_on: entry[:paymentOn].iso8601)
            end,
            without_date: forecast.undated.map { in_euros(_1) }
          }
        end

        def project_json(project)
          in_euros(project.except(:id, :items, :hourly, :unpaidInvoices, :lead)).merge(
            map_id: project[:id], lead: project.dig(:lead, :name),
            design_hour_eur: GetProjectBudget.euros(project.dig(:hourly, :cents)), design_hour_final: project.dig(:hourly, :final),
            unpaid_invoices: project[:unpaidInvoices].map { in_euros(_1.except(:id)) }.presence
          ).compact
        end

        def summarize_result(data) = { projects: data[:projects].size, findings: data[:findings].size }
    end
  end
end

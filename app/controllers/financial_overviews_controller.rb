# « Situation financière » (/financial-overview, /teams/:id/financial-overview):
# every project's money on one page (FinancialOverview), for a team's members
# or for a freelance designer's own projects. Read only: budgets, invoices,
# expenses and hours are noted on each project's « Temps et dépenses ».
class FinancialOverviewsController < ApplicationController
  include TeamScoped

  before_action :set_team, if: -> { params[:team_id] }

  def show
    scopes = FinancialOverview.scopes_for(Current.user)
    # Someone who only works in teams has no page of their own.
    return redirect_to(team_financial_overview_path(scopes.first[:id])) if @team.nil? && scopes.any? && scopes.first[:id]

    overview = FinancialOverview.new(Current.user, team: @team)
    render inertia: "financial_overviews/show", props: {
      team: @team && { id: @team.id, name: @team.name }, scopes:,
      overview: (overview.as_json if overview.available?)
    }
  end
end

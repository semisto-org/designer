# The opportunities on the team's public internship page (admins).
module Teams
  class InternshipOpportunitiesController < ApplicationController
    include TeamScoped

    before_action :set_team
    before_action :require_team_admin!
    before_action :set_opportunity, only: %i[update destroy]

    def create
      opportunity = @team.internship_opportunities.new(opportunity_params)
      opportunity.position = @team.internship_opportunities.maximum(:position).to_i + 1
      save(opportunity, t("internships.team.flash.opportunity_added"))
    end

    def update
      @opportunity.assign_attributes(opportunity_params)
      save(@opportunity, t("internships.team.flash.opportunity_saved"))
    end

    # The candidacies forget it too.
    def destroy
      @opportunity.destroy!
      @team.internship_candidacies.where("? = ANY(opportunity_ids)", @opportunity.id)
        .update_all([ "opportunity_ids = array_remove(opportunity_ids, ?)", @opportunity.id ])
      redirect_to team_interns_path(@team), notice: t("internships.team.flash.opportunity_removed"), status: :see_other
    end

    private
      def set_opportunity
        @opportunity = @team.internship_opportunities.find_by(id: params[:id])
        head :not_found unless @opportunity
      end

      def opportunity_params
        params.fetch(:opportunity, {}).permit(:title, :period, :description, :map_id, :active).tap do |p|
          p[:map_id] = p[:map_id].presence if p.key?(:map_id)
        end
      end

      def save(opportunity, notice)
        if opportunity.save
          redirect_to team_interns_path(@team), notice:, status: :see_other
        else
          redirect_to team_interns_path(@team), inertia: { errors: opportunity.errors.to_hash(true).transform_values(&:first).transform_keys { _1 == :map ? :map_id : _1 } }, status: :see_other
        end
      end
  end
end

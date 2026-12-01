# The team's « Stagiaires » page (/teams/:id/interns, Team plan): the people
# who would like to join the team as interns, where they live in relation to
# the team's places, their state (interested, contacted, interning, alumni)
# and the projects they were welcomed on. Every member reads it and moves
# people along (decided with Michael, 2026-12-01); admins set the public
# page and its opportunities (InternshipPagesController).
module Teams
  class InternsController < ApplicationController
    include TeamScoped

    before_action :set_team
    before_action :set_candidacy, only: %i[update destroy]

    def index
      render inertia: "teams/interns", props: Teams::InternsPayload.new(@team, Current.user).as_json
    end

    def update
      if @candidacy.update(params.fetch(:candidacy, {}).permit(:status, :team_note))
        redirect_to team_interns_path(@team), notice: t("internships.team.flash.updated", name: @candidacy.display_name), status: :see_other
      else
        redirect_to team_interns_path(@team), alert: @candidacy.errors.full_messages.to_sentence, status: :see_other
      end
    end

    # An admin removes someone from the pool (a candidacy that waits for its
    # account and will never be taken, for instance). The person can always
    # come back through the public page.
    def destroy
      return require_team_admin! unless team_admin?
      @candidacy.destroy!
      redirect_to team_interns_path(@team), notice: t("internships.team.flash.removed", name: @candidacy.display_name), status: :see_other
    end

    private
      def set_candidacy
        @candidacy = @team.internship_candidacies.find_by(id: params[:id])
        head :not_found unless @candidacy
      end
  end
end

# « Accueillir sur ce projet » (Internships::Welcome) and its undoing, from
# the team's « Stagiaires » page. Any member of the team.
module Teams
  class InternPlacementsController < ApplicationController
    include TeamScoped

    before_action :set_team
    before_action :set_candidacy

    def create
      map = @team.maps.active.find_by(id: params[:map_id])
      return redirect_back_with(t("internships.team.errors.not_team_map")) unless map
      return redirect_back_with(t("maps.errors.read_only")) if map.read_only_by_plan?
      Internships::Welcome.call(@candidacy, map, by: Current.user)
      redirect_to team_interns_path(@team), notice: t("internships.team.flash.welcomed", name: @candidacy.display_name, map: map.name), status: :see_other
    rescue Internships::Welcome::Refused => error
      redirect_back_with(error.message)
    end

    def destroy
      placement = @candidacy.placements.find_by(id: params[:id])
      return head(:not_found) unless placement
      Internships::Welcome.undo(placement)
      redirect_to team_interns_path(@team), notice: t("internships.team.flash.unwelcomed", name: @candidacy.display_name, map: placement.map.name), status: :see_other
    end

    private
      def set_candidacy
        @candidacy = @team.internship_candidacies.find_by(id: params[:intern_id])
        head :not_found unless @candidacy
      end

      def redirect_back_with(message)
        redirect_to team_interns_path(@team), alert: message, status: :see_other
      end
  end
end

# « Équipes »: links a team to the hub that shows its maps' discussions in
# My Semisto (HubLink). JSON, so the key is only ever in the response that
# shows it once. Creating it again replaces the key.
module Admin
  class HubLinksController < BaseController
    forbid_while_impersonating only: :create

    before_action :set_team

    def create
      key = HubLink.issue!(@team, by: Current.user)
      record "hub_linked"
      render json: { key: }, status: :created
    end

    def destroy
      if @team.hub_link
        @team.hub_link.destroy!
        record "hub_unlinked"
      end
      redirect_to admin_teams_path, notice: t("admin.teams.flash.hub_unlinked", name: @team.name), status: :see_other
    end

    private
      def set_team = @team = Organization.find(params[:team_id])
      def record(action) = AdminEvent.record!(action, admin: Current.user, request:, team_id: @team.id, label: @team.name)
  end
end

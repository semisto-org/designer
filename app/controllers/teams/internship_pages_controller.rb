# The team's public internship page settings (admins): on or off, and its
# words of welcome. Turning it on needs the Team plan.
module Teams
  class InternshipPagesController < ApplicationController
    include TeamScoped

    before_action :set_team
    before_action :require_team_admin!

    def update
      attrs = params.fetch(:page, {}).permit(:open, :intro)
      opening = ActiveModel::Type::Boolean.new.cast(attrs[:open])
      if opening && !@team.internships_allowed?
        return redirect_to team_interns_path(@team), alert: t("internships.team.errors.team_plan"), status: :see_other
      end
      changes = {}
      changes[:internships_open] = opening unless attrs[:open].nil?
      changes[:internships_intro] = attrs[:intro].to_s.strip.presence if attrs.key?(:intro)
      if @team.update(changes)
        redirect_to team_interns_path(@team), notice: t("internships.team.flash.page_saved"), status: :see_other
      else
        redirect_to team_interns_path(@team), inertia: { errors: { intro: @team.errors.full_messages.to_sentence } }, status: :see_other
      end
    end
  end
end

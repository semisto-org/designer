# « Inviter » on the team's « Stagiaires » page: any member sends the link to
# the team's internship page to one or more addresses (a former student, a
# whole class), with a word of their own. Only while the page is live.
module Teams
  class InternshipInvitationsController < ApplicationController
    include TeamScoped

    MAX_PER_SEND = 30

    before_action :set_team
    rate_limit to: 10, within: 10.minutes, only: :create,
      with: -> { redirect_to team_interns_path(@team), alert: t("internships.team.errors.rate_limited"), status: :see_other }

    def create
      return redirect_to(team_interns_path(@team), alert: t("internships.team.errors.page_offline"), status: :see_other) unless @team.internships_live?
      emails = params.fetch(:invitation, {})[:emails].to_s.split(/[\s,;]+/).map { _1.strip.downcase }.compact_blank.uniq
      valid, invalid = emails.partition { _1.match?(URI::MailTo::EMAIL_REGEXP) }
      members = @team.users.pluck(:email_address).map(&:downcase)
      valid -= members
      if valid.empty? || valid.size > MAX_PER_SEND || invalid.any?
        message = invalid.any? ? t("internships.team.errors.invalid_emails", emails: invalid.join(", ")) : t("internships.team.errors.emails", max: MAX_PER_SEND)
        return redirect_to team_interns_path(@team), inertia: { errors: { emails: message } }, status: :see_other
      end
      note = params.fetch(:invitation, {})[:note]
      valid.each do |email|
        invitation = @team.internship_invitations.find_or_initialize_by(email:)
        invitation.invited_by = Current.user
        invitation.deliver!(note:)
      end
      redirect_to team_interns_path(@team), notice: t("internships.team.flash.invited", count: valid.size), status: :see_other
    end

    def destroy
      @team.internship_invitations.where(id: params[:id]).destroy_all
      redirect_to team_interns_path(@team), status: :see_other
    end
  end
end

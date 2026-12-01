# « Stagiaires »: the invitation to a team's internship page, the news to the
# team that someone would like to join as an intern, and, for a candidacy
# that waits for its account (imported), the call to sign in and take it.
class InternshipMailer < ApplicationMailer
  def invite(invitation, note = nil)
    @team = invitation.organization
    @inviter = invitation.invited_by
    @note = note
    @url = internship_page_url(@team.slug)
    mail to: invitation.email, reply_to: @inviter&.email_address,
      subject: t(".subject", team: @team.name)
  end

  def received(candidacy, user)
    @candidacy = candidacy
    @team = candidacy.organization
    @user = user
    @url = team_interns_url(@team, anchor: "candidacy-#{candidacy.id}")
    mail to: user.email_address, reply_to: candidacy.email,
      subject: t(".subject", name: candidacy.display_name, team: @team.name)
  end

  def claim(candidacy)
    @candidacy = candidacy
    @team = candidacy.organization
    @url = internship_page_url(@team.slug)
    mail to: candidacy.email, subject: t(".subject", team: @team.name)
  end
end

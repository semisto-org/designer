# « Inviter » on a team's « Stagiaires » page: an e-mail with the link to the
# team's internship page, sent by any member to a former student, say. The
# record only remembers who was invited, so the page can show those who have
# not answered yet; sending again to the same address updates it.
class InternshipInvitation < ApplicationRecord
  belongs_to :organization
  belongs_to :invited_by, class_name: "User", optional: true

  normalizes :email, with: ->(e) { e.to_s.strip.downcase }
  validates :email, presence: true, format: { with: URI::MailTo::EMAIL_REGEXP }, uniqueness: { scope: :organization_id }

  def deliver!(note: nil)
    update!(last_sent_at: Time.current)
    InternshipMailer.invite(self, note.to_s.strip.first(InternshipCandidacy::TEXT_MAX_LENGTH).presence).deliver_later
  end
end

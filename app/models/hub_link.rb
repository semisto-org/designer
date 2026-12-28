# A team whose people work in another app of Semisto's suite: a hub, in My
# Semisto. That app shows them the discussions of the team's maps, live,
# through /api/hub, with this key (`Authorization: Bearer thl_…`).
#
# The key opens the team's maps only, and only for a member of the team, who
# sees what they see here. Granted by Semisto from the admin
# (Admin::HubLinksController), shown once; a new key replaces the one before.
class HubLink < ApplicationRecord
  PREFIX = "thl"

  belongs_to :organization
  belongs_to :created_by, class_name: "User", optional: true

  validates :organization_id, uniqueness: true

  # The key itself, to show once.
  def self.issue!(organization, by:)
    secret = SecretDigest.generate(PREFIX)
    find_or_initialize_by(organization:).update!(created_by: by, token_digest: SecretDigest.digest(secret), token_hint: secret.last(4), last_used_at: nil)
    secret
  end

  def self.authenticate(secret)
    find_by(token_digest: SecretDigest.digest(secret)) if secret.to_s.start_with?("#{PREFIX}_")
  end

  # Throttled: a hub asks every few seconds.
  def record_use!
    update_column(:last_used_at, Time.current) if last_used_at.nil? || last_used_at < 5.minutes.ago
  end
end

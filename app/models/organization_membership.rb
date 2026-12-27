# A person in a team, as admin or member. The team always keeps at least one
# admin: the last one can neither leave nor be demoted (the whole team can
# still be deleted).
#
# Leaving a team does not take one's maps out of it: the team keeps working
# on them ("un stagiaire part, ses cartes restent"), and the owner can still
# take a map out from its sharing dialog.
class OrganizationMembership < ApplicationRecord
  ROLES = %w[admin member].freeze
  # The first draft of the model had these roles; they mean "member".
  LEGACY_ROLES = %w[designer intern].freeze

  # The most hours someone can give the team in a week.
  MAX_WEEKLY_MINUTES = 60 * 60

  belongs_to :organization
  belongs_to :user

  # The hours this person has for the team's projects in a week, said once
  # (Teams::Workload); nil until they are.
  validates :weekly_minutes, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: MAX_WEEKLY_MINUTES }, allow_nil: true

  normalizes :role, with: ->(r) { LEGACY_ROLES.include?(r.to_s) ? "member" : r.to_s }
  validates :role, inclusion: { in: ROLES }
  validates :user_id, uniqueness: { scope: :organization_id }
  validate :keeps_an_admin, on: :update, if: :will_save_change_to_role?

  before_destroy :ensure_not_last_admin, unless: :destroyed_by_association
  after_destroy :purge_lost_access, unless: :destroyed_by_association
  after_destroy :leave_channels, unless: :destroyed_by_association
  # Only an admin pays for the team's maps: leaving or stepping down ends it.
  after_destroy :stop_paying_for_team, unless: :destroyed_by_association
  after_update :stop_paying_for_team, if: -> { saved_change_to_role? && !admin? }

  # Tasks given to this person's address on the team's maps before they
  # joined become theirs.
  after_create { Task.hand_over!(user, emails: user.email_address, maps: organization.maps.select(:id)) }

  scope :admins, -> { where(role: "admin") }
  # Follow the team's discussions in My Semisto (HubLink).
  scope :in_hub, -> { where.not(hub_seen_at: nil).where(organization_id: HubLink.select(:organization_id)) }

  # Throttled: a hub asks every few seconds.
  def seen_in_hub!
    update_column(:hub_seen_at, Time.current) if hub_seen_at.nil? || hub_seen_at < 1.day.ago
  end

  def admin? = role == "admin"

  # The only admin left: they cannot leave, be removed or demoted.
  def last_admin?
    role_in_database == "admin" && organization.memberships.admins.where.not(id:).none?
  end

  private
    def keeps_an_admin
      errors.add(:role, :last_admin) if role != "admin" && last_admin?
    end

    def ensure_not_last_admin
      return unless last_admin?
      errors.add(:base, :last_admin)
      throw :abort
    end

    def stop_paying_for_team
      Organization.where(id: organization_id, billing_user_id: user_id).update_all(billing_user_id: nil)
    end

    # The team's channels: let back in only by whoever is there.
    def leave_channels
      channels = organization.team_channels.select(:id)
      TeamChannelMember.where(user_id:, team_channel_id: channels).delete_all
      CommentSubscription.where(user_id:, commentable_type: "TeamChannel", commentable_id: channels).delete_all
    end

    # Comment subscriptions on team maps the person can no longer open.
    def purge_lost_access
      Organization.purge_lost_access(users: [ user ], maps: organization.maps.to_a)
    end
end

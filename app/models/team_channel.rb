# A channel of a team's « Messages » that belongs to no project: « Général »,
# which every team has, and the ones its members create (« Pépinière »,
# « Devis et factures »). Open to the whole team, or `restricted` to the
# people chosen (TeamChannelMember), and then unseen by everyone else, team
# admins included.
#
# It is a discussion room like a map's own discussion and answers the same
# questions (chat_member?, chat_participants, chat_audience, chat_messages),
# so the bell, the phones and the e-mail digest treat both alike
# (Collab::ChatInbox, ChatAlert, ChatPush, ChatDigest, CommentSubscription).
#
# Channels come with the Team plan (Organization#channels_allowed?). When it
# ends they stay readable, and nothing is deleted.
class TeamChannel < ApplicationRecord
  NAME_MAX_LENGTH = 60

  belongs_to :organization
  belongs_to :created_by, class_name: "User", optional: true
  has_many :channel_members, class_name: "TeamChannelMember", dependent: :delete_all
  has_many :members, through: :channel_members, source: :user
  # Its messages go in one statement: what was spoken goes first.
  before_destroy -> { messages.with_attached_voice.where.not(voice_seconds: nil).find_each(&:erase_voice) }, prepend: true
  has_many :messages, class_name: "TeamMessage", dependent: :delete_all
  has_many :comment_reads, as: :commentable, dependent: :delete_all
  has_many :comment_subscriptions, as: :commentable, dependent: :delete_all

  # A name typed the Slack way (« #pépinière ») loses its « # ».
  normalizes :name, with: ->(name) { name.to_s.squish.delete_prefix("#").strip }
  validates :name, presence: true, length: { maximum: NAME_MAX_LENGTH }
  # Restricted channels are left out: refusing a name would tell they exist.
  validates :name, uniqueness: { scope: :organization_id, case_sensitive: false, conditions: -> { where(restricted: false, archived_at: nil) } },
            if: -> { !restricted? && !archived? && (new_record? || name_changed?) }
  validate :general_stays_open, if: :general?

  scope :active, -> { where(archived_at: nil) }
  scope :ordered, -> { order(general: :desc).order(Arel.sql("lower(team_channels.name)"), :id) }
  # The channels `user` can read, across their teams.
  scope :readable_by, ->(user) {
    where(organization_id: OrganizationMembership.where(user_id: user.id).select(:organization_id))
      .where("NOT team_channels.restricted OR team_channels.id IN (?)", TeamChannelMember.where(user_id: user.id).select(:team_channel_id))
  }

  # The team's « Général », made the first time someone needs it.
  def self.general_for(organization)
    organization.team_channels.find_by(general: true) ||
      organization.team_channels.create!(general: true, name: I18n.t("messages.general"))
  rescue ActiveRecord::RecordNotUnique
    organization.team_channels.find_by!(general: true)
  end

  # « Général » is called in the reader's own language, whoever saw it first.
  def name = general? ? I18n.t("messages.general") : super

  def archived? = archived_at.present?

  # Written in: the plan allows it and nobody archived the channel.
  def chat_open? = !archived? && organization.channels_allowed?

  def chat_member?(user)
    return false unless user && organization.member?(user)
    !restricted? || channel_members.exists?(user_id: user.id)
  end

  def chat_participants
    people = User.where(id: organization.memberships.select(:user_id))
    restricted? ? people.where(id: channel_members.select(:user_id)) : people
  end

  # Everyone in it hears of every message, unless they chose otherwise.
  def chat_audience = chat_participants
  def chat_audience?(user) = chat_member?(user)
  def chat_messages = messages

  # Renames it, changes its people, archives it: who made it, or a team admin
  # who can read it. « Général » stays as it is.
  def manageable_by?(user)
    return false if general? || !chat_member?(user)
    created_by_id == user.id || organization.admin?(user)
  end

  # The people of a restricted channel: members of the team only, and always
  # `by`, who would otherwise lock themselves out.
  def set_people!(user_ids, by:)
    wanted = organization.memberships.where(user_id: Array(user_ids).map(&:to_i) | [ by.id ]).pluck(:user_id)
    transaction do
      gone = channel_members.where.not(user_id: wanted)
      comment_subscriptions.where(user_id: gone.select(:user_id)).delete_all
      gone.delete_all
      (wanted - channel_members.pluck(:user_id)).each { |id| channel_members.create!(user_id: id) }
    end
  end

  def path = Rails.application.routes.url_helpers.messages_channel_path(self)

  private
    def general_stays_open
      errors.add(:base, :invalid) if restricted? || archived?
    end
end

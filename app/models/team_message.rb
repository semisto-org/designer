# One message in a team's channel (TeamChannel). Plain text, like a map's
# comments: @mentions are resolved here, against the people who can read the
# channel. Deleting is soft. Each change is told to the open tabs
# (TeamChannelChannel), and a new message reaches its readers through
# Collab::ChannelNotifier.
class TeamMessage < ApplicationRecord
  MAX_LENGTH = Comment::MAX_LENGTH

  belongs_to :team_channel
  belongs_to :author, class_name: "User"

  normalizes :body, with: ->(b) { b.to_s.gsub(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/, "").gsub("\r\n", "\n").strip }
  validates :body, presence: true, length: { maximum: MAX_LENGTH }

  before_save :resolve_mentions, if: -> { new_record? || will_save_change_to_body? }
  before_update :stamp_edit, if: :will_save_change_to_body?
  after_create_commit -> { ChannelNotificationJob.perform_later(self) }
  after_update_commit :notify_new_mentions, if: :saved_change_to_body?
  after_commit :relay_live

  scope :visible, -> { where(deleted_at: nil) }
  scope :chronological, -> { order(:created_at, :id) }
  scope :not_written_by, ->(user) { where.not(author_id: user.id) }

  def room = team_channel
  def deleted? = deleted_at.present?
  def author_name = author.display_name
  def human_author_id = author_id
  def written_by?(user) = author_id == user&.id
  def mentioned_users = team_channel.chat_participants.where(id: mentioned_user_ids)

  def soft_delete! = update!(deleted_at: Time.current)

  # One applause per person, added and taken back in one statement so two
  # people clapping at once both count.
  def applaud!(user, clap)
    without = "array_remove(applauded_by_ids, #{user.id.to_i}::bigint)"
    self.class.where(id:).update_all("applauded_by_ids = #{clap ? "array_append(#{without}, #{user.id.to_i}::bigint)" : without}")
    reload
    relay_live
  end

  private
    def resolve_mentions
      self.mentioned_user_ids = Collab::Mentions.parse(body, team_channel.chat_participants).map(&:id)
    end

    def stamp_edit
      self.edited_at = Time.current
    end

    def notify_new_mentions
      change = saved_change_to_mentioned_user_ids or return
      added = change.last - change.first
      ChannelNotificationJob.perform_later(self, only_mentions: added) if added.any?
    end

    def relay_live
      TeamChannelChannel.broadcast_to(team_channel, { type: destroyed? || deleted? ? "delete" : "upsert", id: })
    end
end

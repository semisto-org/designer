# One message of a project's client channel (ClientChannel), written by
# someone of the team (`author`) or by a guest (`client_guest`). It can point
# at the land (`location`), carry a photo of the map and a document. Plain
# text; @mentions reach the team only. Deleting is soft.
#
# A new message reaches the team through Collab::ChannelNotifier (the bell,
# phones, the digest) and the guests through Clients::Delivery (e-mail).
class ClientMessage < ApplicationRecord
  include PointLocation

  MAX_LENGTH = Comment::MAX_LENGTH

  belongs_to :client_channel
  belongs_to :author, class_name: "User", optional: true
  belongs_to :client_guest, optional: true
  belongs_to :map_photo, optional: true
  belongs_to :map_document, optional: true

  normalizes :body, with: ->(b) { b.to_s.gsub(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/, "").gsub("\r\n", "\n").strip }, apply_to_nil: true
  # A photo speaks for itself.
  validates :body, presence: true, if: -> { map_photo_id.nil? && map_photo.nil? && map_document.nil? }
  validates :body, length: { maximum: MAX_LENGTH }
  validate :one_author
  validate :files_of_this_map

  before_save :resolve_mentions, if: -> { new_record? || will_save_change_to_body? }
  before_update :stamp_edit, if: :will_save_change_to_body?
  after_create_commit :notify
  after_update_commit :notify_new_mentions, if: :saved_change_to_body?
  after_commit :relay_live

  scope :visible, -> { where(deleted_at: nil) }
  scope :chronological, -> { order(:created_at, :id) }
  # A guest's messages have no author: never the person's own.
  scope :not_written_by, ->(user) { where("client_messages.author_id IS DISTINCT FROM ?", user.id) }

  def room = client_channel
  def deleted? = deleted_at.present?
  def from_client? = client_guest_id.present?
  def author_name = from_client? ? client_guest.name : author.display_name
  def author_avatar_url = from_client? ? nil : author.avatar_url
  def human_author_id = author_id
  def written_by?(user) = author_id.present? && author_id == user&.id
  def mentioned_users = client_channel.chat_participants.where(id: mentioned_user_ids)

  # What stands for the message where only words fit: the bell, a phone, a list.
  def excerpt(length)
    Collab::MessageFormat.excerpt(body, length).presence || I18n.t(map_photo_id ? "messages.client.a_photo" : "messages.client.a_document")
  end

  # A document joined only to this message goes with it, as in Comment.
  def soft_delete!
    transaction do
      update!(deleted_at: Time.current)
      map_document.destroy! if map_document && !map_document.in_library? && !Comment.exists?(map_document_id:)
    end
  end

  def applaud!(user, clap)
    without = "array_remove(applauded_by_ids, #{user.id.to_i}::bigint)"
    self.class.where(id:).update_all("applauded_by_ids = #{clap ? "array_append(#{without}, #{user.id.to_i}::bigint)" : without}")
    reload
    relay_live
  end

  private
    def one_author
      errors.add(:base, :invalid) unless [ author || author_id, client_guest || client_guest_id ].one?(&:present?)
    end

    def files_of_this_map
      return unless client_channel
      errors.add(:map_photo, :invalid) if map_photo && map_photo.map_id != client_channel.map_id
      errors.add(:map_document, :invalid) if map_document && map_document.map_id != client_channel.map_id
    end

    def resolve_mentions
      self.mentioned_user_ids = Collab::Mentions.parse(body, client_channel.chat_participants).map(&:id)
    end

    def stamp_edit
      self.edited_at = Time.current
    end

    def notify
      ChannelNotificationJob.perform_later(self)
      Clients::Delivery.schedule(self)
    end

    def notify_new_mentions
      change = saved_change_to_mentioned_user_ids or return
      added = change.last - change.first
      ChannelNotificationJob.perform_later(self, only_mentions: added) if added.any?
    end

    def relay_live
      ClientChatChannel.broadcast_to(client_channel, { type: destroyed? || deleted? ? "delete" : "upsert", id: })
    end
end

# Someone the project is for, invited to its client channel (ClientChannel)
# with a name and an e-mail address, and no account. Their private link
# (/conversation/:token) opens the conversation and lets them answer; when
# answers by e-mail are configured (Clients::ReplyAddress), so does replying
# to the message they received.
#
# Taken out of the conversation (`revoke!`), their link stops at once; what
# they wrote stays. Inviting the same address again gives a new link.
class ClientGuest < ApplicationRecord
  belongs_to :client_channel
  belongs_to :invited_by, class_name: "User", optional: true
  has_many :messages, class_name: "ClientMessage", dependent: :restrict_with_error

  has_secure_token :token, length: 40

  normalizes :name, with: ->(name) { name.to_s.squish }
  normalizes :email, with: ->(email) { email.to_s.strip.downcase }
  validates :name, presence: true, length: { maximum: 80 }
  validates :email, presence: true, length: { maximum: 254 }, format: { with: URI::MailTo::EMAIL_REGEXP }, uniqueness: { scope: :client_channel_id }
  validates :locale, inclusion: { in: ->(_) { I18n.available_locales.map(&:to_s) } }
  validate :room_for_one_more, if: -> { revoked_at.nil? && (new_record? || revoked_at_changed?) }

  # Mail servers may lower the case of an address: letters and digits that survive it.
  before_validation(on: :create) { self.reply_key ||= SecureRandom.alphanumeric(24).downcase }

  scope :active, -> { where(revoked_at: nil) }

  # Adds someone, or brings them back with fresh secrets.
  def self.invite!(channel, name:, email:, by:, locale: I18n.locale)
    guest = channel.guests.find_or_initialize_by(email: normalize_value_for(:email, email))
    if guest.persisted? && guest.revoked_at
      guest.token = generate_unique_secure_token(length: 40)
      guest.reply_key = SecureRandom.alphanumeric(24).downcase
      # What was said while they were away is not for them to discover by e-mail.
      guest.assign_attributes(revoked_at: nil, emailed_until: Time.current, emails: true)
    end
    guest.update!(name:, invited_by: by, locale: locale.to_s)
    guest
  end

  def active? = revoked_at.nil?
  def revoke! = update!(revoked_at: Time.current)
  def path = Rails.application.routes.url_helpers.client_conversation_path(token)

  # The team's view of them.
  def as_inertia
    { id:, name:, email:, path:, emails:, lastSeenAt: last_read_at&.iso8601 }
  end

  private
    def room_for_one_more
      return unless client_channel
      others = client_channel.guests.active.where.not(id:).count
      errors.add(:base, I18n.t("messages.client.errors.too_many", count: ClientChannel::MAX_GUESTS)) if others >= ClientChannel::MAX_GUESTS
    end
end

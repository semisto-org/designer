# What a person tells us with « Un retour ? » (in the editor's header and the
# app's): their words, the page they were on, the map if any, whether they
# would welcome a call and, if they took one, a screenshot they cropped and
# drew on to show what they mean. The browser adds a little context (window,
# screen, language) and the server the deployed commit. Staff read them in
# « Premières heures » (/admin/first-hours) and through the MCP tool
# list_feedback; the browser also sends a copy to Sentry's User Feedback,
# next to the session's replay when one is recording.
class Feedback < ApplicationRecord
  MESSAGE_LIMIT = 4000
  SCREENSHOT_TYPES = %w[image/jpeg image/png image/webp].freeze
  SCREENSHOT_MAX_BYTES = 8.megabytes
  # The browser's description of itself: only these keys, short strings.
  CONTEXT_KEYS = %w[user_agent viewport screen pixel_ratio language timezone platform].freeze
  # What became of it, as the person sees it in « Mes retours » (inspired by
  # UserVoice: the loop closes with a word to the author).
  STATUSES = %w[received reviewing planned done declined].freeze
  REPLY_LIMIT = 4000
  # « En ligne » stays on the bell until the author opens it, at most this long.
  SHIPPED_BELL_WINDOW = 30.days
  NOTE_LOCALES = %w[fr nl].freeze

  belongs_to :user
  belongs_to :map, optional: true
  belongs_to :handled_by, class_name: "User", optional: true
  # Semisto keeps it, not the person: it never counts against their storage.
  has_one_attached :screenshot

  normalizes :message, with: ->(message) { message.strip }
  # A path of this site, as the browser sends it; anything else is dropped
  # (it becomes a link in the admin page and the e-mail).
  normalizes :path, with: ->(path) { path.match?(%r{\A/[^\s]*\z}) ? path.first(500) : nil }
  normalizes :context, with: ->(context) {
    context.to_h.stringify_keys.slice(*CONTEXT_KEYS).transform_values { |value| value.to_s.first(300) }.compact_blank
  }
  validates :message, presence: true, length: { maximum: MESSAGE_LIMIT }
  validates :sentry_replay_id, format: { with: SessionReplay::ID_FORMAT }, allow_nil: true
  validates :status, inclusion: { in: STATUSES }
  validates :reply, length: { maximum: REPLY_LIMIT }
  validate :screenshot_is_an_image

  before_create { self.app_version ||= ENV["SOURCE_COMMIT"].presence&.first(12) }

  scope :newest_first, -> { order(created_at: :desc, id: :desc) }
  # Still waiting for Semisto: neither done nor declined.
  scope :awaiting, -> { where(status: %w[received reviewing planned]) }
  # « Ton retour est en ligne », still waiting on the author's bell.
  scope :shipped_unseen, -> { where(shipped_seen_at: nil).where(shipped_at: SHIPPED_BELL_WINDOW.ago..).order(shipped_at: :desc, id: :desc) }

  # Semisto answers: a new status and/or a few words. With `notify`, the
  # author gets them by e-mail (FeedbackMailer.answered) when something
  # they would care about changed. Choosing « En ligne » here ships it as a
  # deploy would (ship!): the bell, the phone and the e-mail with the link
  # to try it. Returns false when it does not save.
  def answer!(status:, reply:, by:, notify: true)
    self.status = status if status.present?
    self.reply = reply.to_s.strip.presence
    return true unless changed?
    self.status_changed_at = Time.current if status_changed?
    self.handled_by = by
    shipping = status_changed? && self.status == "done" && shipped_at.nil?
    worth_telling = notify && (reply_changed? && self.reply.present? || status_changed? && self.status != "reviewing")
    self.shipped_at = Time.current if shipping
    self.author_notified_at = Time.current if worth_telling
    return false unless save
    if shipping && worth_telling
      Feedbacks::ShippedNotice.new(self).deliver
    elsif worth_telling
      FeedbackMailer.answered(self).deliver_later
    end
    true
  end

  # Production now runs `commit`, which says it answers this feedback
  # (Feedbacks::ReleaseWatch): « En ligne », with the sentence that says
  # what changed ({ "fr" => …, "nl" => … }), and the author hears it.
  def ship!(note: {}, commit: nil, notify: true)
    return false if shipped_at
    now = Time.current
    self.status_changed_at = now unless status == "done"
    self.status = "done"
    self.shipped_at = now
    self.shipped_commit = commit.presence&.first(40)
    self.shipped_note = note.to_h.stringify_keys.slice(*NOTE_LOCALES).transform_values { _1.to_s.strip.first(Feedbacks::ReleaseLines::NOTE_MAX) }.compact_blank
    self.author_notified_at = now if notify
    return false unless save
    Feedbacks::ShippedNotice.new(self).deliver if notify
    true
  end

  # What changed, in the reader's language: the deploy's sentence, else
  # Semisto's reply, else nothing.
  def what_changed(locale = I18n.locale)
    shipped_note[locale.to_s].presence || shipped_note["fr"].presence || shipped_note.values.first.presence || reply.presence
  end

  # Where to try it: the page the person was on when they wrote, else the
  # map, else « Mes retours ». Reached through /feedback/:id/try, which
  # takes it off the bell.
  def try_destination
    path.presence || (map && "/maps/#{map.id}") || "/feedback"
  end

  def try_path = "/feedback/#{id}/try"

  def mark_shipped_seen!
    update_column(:shipped_seen_at, Time.current) if shipped_at && shipped_seen_at.nil?
  end

  # A line of the bell: « Ton retour est en ligne ».
  def as_bell_json
    { id:, message: message.squish.truncate(140), whatChanged: what_changed&.squish&.truncate(200), shippedAt: shipped_at.iso8601,
      map: map && { id: map.id, name: map.name }, url: try_path }
  end

  # What the author reads in « Mes retours ».
  def as_owner_json
    { id:, message:, path:, createdAt: created_at.iso8601, status:, reply:,
      statusChangedAt: status_changed_at&.iso8601,
      map: map && { id: map.id, name: map.name },
      screenshotUrl: screenshot_path,
      shippedAt: shipped_at&.iso8601, whatChanged: shipped_at ? what_changed : nil, tryUrl: shipped_at ? try_path : nil }
  end

  def as_admin_json
    { id:, message:, path:, wantsCall: wants_call, createdAt: created_at.iso8601,
      map: map && { id: map.id, name: map.name },
      replayUrl: sentry_replay_id && SessionReplay.url_for(sentry_replay_id),
      screenshotUrl: screenshot_path,
      context: context.presence, appVersion: app_version,
      status:, reply:, statusChangedAt: status_changed_at&.iso8601, authorNotifiedAt: author_notified_at&.iso8601,
      handledBy: handled_by&.display_name,
      shippedAt: shipped_at&.iso8601, shippedCommit: shipped_commit, shippedNote: shipped_note.presence }
  end

  def screenshot_path
    Rails.application.routes.url_helpers.rails_blob_path(screenshot, only_path: true) if screenshot.attached?
  end

  private
    def screenshot_is_an_image
      return unless screenshot.attached?
      blob = screenshot.blob
      errors.add(:base, I18n.t("feedback.screenshot.invalid")) unless SCREENSHOT_TYPES.include?(blob.content_type)
      errors.add(:base, I18n.t("feedback.screenshot.too_large")) if blob.byte_size > SCREENSHOT_MAX_BYTES
    end
end

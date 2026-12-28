# A message that can be spoken (« Message vocal »): a map's own discussion
# (Comment), a team's channel (TeamMessage) or a client's (ClientMessage). The sound is always the one
# Collab::VoiceRecording made: AAC, which every browser and phone plays.
#
# A spoken message needs no words; where only words fit (the bell, a phone,
# an e-mail, a list), `excerpt` stands for it.
module Voiced
  extend ActiveSupport::Concern

  included do
    has_one_attached :voice
    # Without words, the column keeps an empty text.
    normalizes :body, with: ->(body) { body.to_s }, apply_to_nil: true
    validates :body, presence: true, unless: :wordless?
  end

  def spoken? = voice_seconds.present?
  # What it carries says enough without a text.
  def wordless? = spoken?

  def voice_recording=(recording)
    self.voice_seconds = recording.seconds
    self.voice_peaks = recording.peaks
    voice.attach(io: StringIO.new(recording.data), filename: "voice.m4a", content_type: "audio/mp4", identify: false)
  end

  # What the clients are told of it; the sound itself is at `url`.
  def voice_json(url) = spoken? ? { seconds: voice_seconds, peaks: voice_peaks, url: } : nil

  def excerpt(length)
    words = Collab::MessageFormat.excerpt(body, length)
    return words if words.present? || !spoken?
    I18n.t("collab.chat.voice.excerpt", time: voice_clock)
  end

  # « 1:05 »
  def voice_clock = format("%d:%02d", *voice_seconds.divmod(60))

  # Deleted, a message keeps its place; what was said goes.
  def erase_voice
    voice.purge_later if voice.attached?
  end
end

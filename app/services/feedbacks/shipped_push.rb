module Feedbacks
  # The phone's line for a feedback that shipped: « Ton retour est en ligne »
  # and what changed; a tap opens the map it was about (mobile/src/lib/push.ts).
  # Rings only when the person lets the phone ring (users.chat_notify_push).
  class ShippedPush
    BODY_MAX = 160

    def initialize(feedback, provider: Providers::ExpoPush.new)
      @feedback = feedback
      @provider = provider
    end

    # The tokens reached.
    def deliver
      user = @feedback.user
      return [] unless @provider.configured? && @feedback.shipped_at && user.chat_notify_push
      devices = user.push_devices.to_a
      return [] if devices.empty?
      message = I18n.with_locale(user.locale.presence || I18n.default_locale) do
        { title: I18n.t("feedback.shipped_push.title"),
          body: (@feedback.what_changed || I18n.t("feedback.shipped_push.body", message: @feedback.message)).squish.truncate(BODY_MAX) }
      end
      gone = @provider.deliver(devices.map do |device|
        message.merge(to: device.token, sound: "default", channelId: "discussion",
          data: { type: "feedback", feedbackId: @feedback.id, mapId: @feedback.map_id }.compact)
      end)
      PushDevice.where(token: gone).delete_all if gone.any?
      devices.map(&:token) - gone
    rescue Providers::ExpoPush::Unavailable => error
      Rails.logger.warn("[feedback push] #{error.message}")
      []
    end
  end
end

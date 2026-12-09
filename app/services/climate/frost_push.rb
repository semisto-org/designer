module Climate
  # « Gel annoncé jeudi (−3 °C) : rentre le basilic » on the phones of the
  # people of a map that has potted plants (MapFeature::Potted), the day a
  # frost shows up in the next DAYS_AHEAD days of the forecast (Eric,
  # December 2026: « recevoir il faut rentrer le basilic »). Once per map
  # and frost night, whoever runs it again the same day. The phone setting
  # is the one of the discussions (users.chat_notify_push): one switch for
  # « my phone may ring for this garden ».
  class FrostPush
    DAYS_AHEAD = 2
    NAMES_SHOWN = 4

    def self.deliver_all(provider: Providers::ExpoPush.new, today: Date.current)
      return 0 unless provider.configured?
      map_ids = MapFeature.active.potted.distinct.pluck(:map_id)
      Map.where(id: map_ids).find_each.sum { |map| new(map, provider:, today:).deliver.size }
    end

    def initialize(map, provider: Providers::ExpoPush.new, today: Date.current, potted: nil, forecast: nil)
      @map = map
      @provider = provider
      @today = today
      @potted = potted || PottedPlants.new(map)
      @forecast = forecast
    end

    # The user ids reached (an empty list when there is nothing to say).
    def deliver
      return [] unless @provider.configured? && @potted.any?
      frost = coming_frost or return []
      names = @potted.to_bring_in(frost["minC"])
      return [] if names.empty?
      key = "frost-push/#{@map.id}/#{frost['dates'].first}"
      return [] if Rails.cache.read(key)

      # Whoever asked for their own frost alert on this map hears it there (FrostAlerts).
      subscribed = @map.frost_alerts.select(:user_id)
      devices = PushDevice.where(user_id: @map.participants.where(chat_notify_push: true).where.not(id: subscribed).select(:id)).to_a
      return [] if devices.empty?
      gone = @provider.deliver(devices.map { message(_1, frost, names) })
      PushDevice.where(token: gone).delete_all if gone.any?
      Rails.cache.write(key, true, expires_in: 4.days)
      devices.map(&:user_id).uniq
    rescue Providers::ExpoPush::Unavailable => error
      Rails.logger.warn("[frost push] #{error.message}")
      []
    end

    private
      def coming_frost
        report = @forecast || ForecastReport.new(@map, potted: @potted).as_json
        return unless report["available"]
        frost = Array(report["alerts"]).find { _1["kind"] == "frost" } or return
        soon = frost["dates"].select { (Date.parse(_1) rescue nil)&.between?(@today, @today + DAYS_AHEAD) }
        soon.any? ? frost.merge("dates" => soon) : nil
      end

      def message(device, frost, names)
        user = device.user
        I18n.with_locale(user&.locale.presence || I18n.default_locale) do
          day = I18n.l(Date.parse(frost["dates"].first), format: "%A")
          shown = names.first(NAMES_SHOWN).join(", ")
          shown = I18n.t("climate.frost_push.more", names: shown, count: names.size - NAMES_SHOWN) if names.size > NAMES_SHOWN
          {
            to: device.token,
            title: @map.name,
            body: I18n.t("climate.frost_push.body", day:, temp: frost["minC"].round, names: shown),
            sound: "default",
            channelId: "discussion",
            data: { type: "frost", mapId: @map.id }
          }
        end
      end
  end
end

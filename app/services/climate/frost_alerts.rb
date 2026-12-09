module Climate
  # « Me prévenir du gel » (FrostAlert): each person who asked hears, once per
  # frost spell, that frost is coming on one of their maps within the days
  # they chose, and what on the map it concerns: animals (hay, water that
  # freezes), potted plants to bring in, plants whose cold limit the
  # forecast reaches. To the phone when they have one, else by e-mail.
  class FrostAlerts
    NAMES_SHOWN = 3

    def self.deliver_all(provider: Providers::ExpoPush.new, today: Date.current)
      FrostAlert.includes(:user, :map).group_by(&:map).sum do |map, alerts|
        new(map, alerts, provider:, today:).deliver.size
      end
    end

    def initialize(map, alerts, provider: Providers::ExpoPush.new, today: Date.current, forecast: nil)
      @map = map
      @alerts = alerts
      @provider = provider
      @today = today
      @forecast = forecast
    end

    # The alerts sent this time.
    def deliver
      frost = frost_alert or return []
      @alerts.filter_map do |alert|
        dates = frost["dates"].map { Date.parse(_1) }.select { _1.between?(@today, @today + alert.days_ahead) }
        next if dates.empty?
        first = dates.min
        # Already announced: a frost day still ahead (or today) was told.
        next if alert.last_frost_on && alert.last_frost_on >= @today
        send_to(alert, first, frost)
        alert.update_columns(last_frost_on: first)
        alert
      end
    rescue Providers::ExpoPush::Unavailable => error
      Rails.logger.warn("[frost alerts] #{error.message}")
      []
    end

    # What on the map the frost concerns, in the user's language.
    def concerns(frost)
      list = []
      animals = @map.features.active.where(layer: "animals").pluck(:properties).map { _1["name"].presence }.compact.uniq
      count = @map.features.active.where(layer: "animals").count
      list << I18n.t("climate.frost_alert.animals", count:, names: animals.first(NAMES_SHOWN).join(", ")) if count.positive?
      bring_in = Array(frost["bringIn"])
      list << I18n.t("climate.frost_alert.bring_in", names: shorten(bring_in)) if bring_in.any?
      plants = Array(frost["plants"]).map { _1["name"] }
      list << I18n.t("climate.frost_alert.plants", names: shorten(plants)) if plants.any?
      list
    end

    private
      def frost_alert
        report = @forecast || ForecastReport.new(@map).as_json
        return unless report["available"]
        Array(report["alerts"]).find { _1["kind"] == "frost" }
      end

      def send_to(alert, first, frost)
        user = alert.user
        I18n.with_locale(user.locale.presence || I18n.default_locale) do
          day = I18n.l(first, format: "%A %-d %B")
          title = I18n.t("climate.frost_alert.title", map: @map.name)
          body = I18n.t("climate.frost_alert.body", day:, temp: frost["minC"].round)
          details = concerns(frost)
          devices = @provider.configured? ? user.push_devices.to_a : []
          if devices.any?
            gone = @provider.deliver(devices.map { { to: _1.token, title:, body: [ body, *details ].join(" "), sound: "default", channelId: "discussion", data: { type: "frost", mapId: @map.id } } })
            PushDevice.where(token: gone).delete_all if gone.any?
          else
            FrostAlertMailer.coming(alert, day:, temp: frost["minC"].round, details:).deliver_later
          end
        end
      end

      def shorten(names)
        shown = names.first(NAMES_SHOWN).join(", ")
        names.size > NAMES_SHOWN ? I18n.t("climate.frost_push.more", names: shown, count: names.size - NAMES_SHOWN) : shown
      end
  end
end

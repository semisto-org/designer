module Walks
  # One stop of a walk (ClientWalk#stops), read from what the page sends:
  # only these keys, each within its bounds.
  module Stop
    SEASONS = %w[winter spring summer autumn].freeze
    SUN_DAYS = %w[winter equinox summer].freeze
    LAST_YEAR = 30
    NAME = 80
    SENTENCE = 400
    # The small picture on the strip of the person who composes: theirs alone.
    PICTURE = %r{\Adata:image/(?:jpeg|webp);base64,[A-Za-z0-9+/=]{1,40000}\z}
    # What a client receives of a stop.
    PUBLIC = %w[id name sentence view year season today compare sun].freeze

    module_function

    def read(asked)
      asked = asked.to_h.stringify_keys
      id = asked["id"].to_s
      raise ClientWalk::Refused, I18n.t("relief_walk.errors.unreadable") unless id.match?(/\A[a-z0-9]{6,24}\z/)
      {
        "id" => id, "name" => words(asked["name"], NAME), "sentence" => words(asked["sentence"], SENTENCE),
        "view" => view(asked["view"]), "year" => number(asked["year"], 0..LAST_YEAR).round,
        "season" => SEASONS.include?(asked["season"]) ? asked["season"] : "summer",
        # The land as it is, before anything of the project.
        "today" => asked["today"] == true,
        "compare" => asked["compare"] == true && asked["today"] != true,
        "sun" => sun(asked["sun"]),
        "picture" => (asked["picture"] if asked["picture"].is_a?(String) && asked["picture"].match?(PICTURE))
      }
    end

    # Without the picture of the composing side.
    def public(stop) = stop.slice(*PUBLIC)

    def words(value, most) = value.to_s.gsub(/[\u0000-\u001F\u007F]+/, " ").squish.first(most)

    def number(value, range)
      number = Float(value, exception: false)
      raise ClientWalk::Refused, I18n.t("relief_walk.errors.unreadable") unless number&.finite?
      number.clamp(range)
    end

    # As the map says it (relief/sharedView.ts), whatever the size of the window.
    def view(asked)
      asked = asked.respond_to?(:to_h) ? asked.to_h.stringify_keys : {}
      lng, lat = asked["center"]
      { "center" => [ number(lng, -180..180).round(7), number(lat, -90..90).round(7) ], "zoom" => number(asked["zoom"], 0..26).round(3),
        "bearing" => number(asked["bearing"], -360..360).round(1), "pitch" => number(asked["pitch"], 0..90).round(1) }
    end

    def sun(asked)
      return unless asked.is_a?(Hash)
      asked = asked.stringify_keys
      { "date" => asked["date"], "minutes" => number(asked["minutes"], 0..1435).round } if SUN_DAYS.include?(asked["date"])
    end
  end
end

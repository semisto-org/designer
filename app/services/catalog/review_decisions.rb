module Catalog
  # What a reviewer decided on a sheet, as their screen sends it: read here
  # once, so that nothing else reaches the catalogue.
  #
  #   { "naming" => { "act" => "rename", "to" => "Salvia nemorosa" },   # or keep, merge + target_id
  #     "fields" => { "height_max_m" => { "value" => 0.6, "how" => "take",
  #                                       "page" => "wikipedia_fr", "url" => …, "excerpt" => … } },
  #     "merge"  => { "strata" => "this" },                              # or kept, both
  #     "photos" => { "main" => 12, "out" => [ 13 ], "add" => [ { "id" => …, "part" => "flower" } ] } }
  #
  # `page` says where the value comes from: a page read next to the sheet
  # (wikipedia_en, wikipedia_fr, gbif), another one (web), the plant itself
  # (observed), or nothing.
  class ReviewDecisions
    SOURCES = { "wikipedia_en" => "wikipedia", "wikipedia_fr" => "wikipedia", "gbif" => "gbif", "web" => "web", "observed" => "observed" }.freeze
    # Pages that can be quoted (CC BY-SA): the passage stays with the value.
    QUOTABLE = %w[wikipedia].freeze
    HOWS = %w[keep take edit].freeze
    PICKS = %w[kept this both].freeze
    MAX_EXCERPT = 400

    # A decision that cannot be kept, with the reason to show (`key` under
    # plant_review.errors).
    class Invalid < StandardError
      attr_reader :key, :field
      def initialize(key, field = nil)
        @key = key
        @field = field
        super(key.to_s)
      end
    end

    attr_reader :naming, :fields, :merge, :photos

    # `strict`: a value the field cannot hold is an error, instead of being
    # left out.
    def initialize(raw, strict: false)
      raw = raw.respond_to?(:to_unsafe_h) ? raw.to_unsafe_h : raw.to_h
      raw = raw.deep_stringify_keys
      @strict = strict
      @naming = read_naming(raw["naming"])
      @fields = raw["fields"].to_h.slice(*ReviewFields.names).filter_map { |field, d| read_field(field, d)&.then { [ field, _1 ] } }.to_h
      @merge = raw["merge"].to_h.slice(*ReviewFields.names).select { |_, pick| PICKS.include?(pick) }
      @photos = read_photos(raw["photos"].to_h)
    end

    def merge? = naming&.dig("act") == "merge"
    def rename? = naming&.dig("act") == "rename"

    def as_json(*) = { "naming" => naming, "fields" => fields, "merge" => merge, "photos" => photos }.compact_blank

    private
      def read_naming(raw)
        raw = raw.to_h
        case raw["act"]
        when "keep" then { "act" => "keep" }
        when "rename" then raw["to"].to_s.squish.first(120).presence&.then { { "act" => "rename", "to" => _1 } }
        when "merge" then raw["target_id"].to_i.then { |id| { "act" => "merge", "target_id" => id } if id.positive? }
        end
      end

      def read_field(field, raw)
        raw = raw.to_h
        return unless HOWS.include?(raw["how"])
        ok, value = ReviewFields.cast(field, raw["value"])
        return refuse(:value, field) unless ok
        page = raw["page"].presence_in(SOURCES.keys)
        url = raw["url"].to_s.strip.presence
        return refuse(:url, field) if url && !(url.length <= 500 && url.match?(%r{\Ahttps?://[^\s/]+\.[^\s/]+\S*\z}))
        return refuse(:url, field) if page == "web" && url.nil?
        # PFAF only cross-checks, even when its address is pasted by hand.
        return refuse(:pfaf, field) if url&.match?(%r{\Ahttps?://([^/]+\.)?pfaf\.org(/|\z|:)}i)
        excerpt = raw["excerpt"].to_s.squish.truncate(MAX_EXCERPT).presence if QUOTABLE.include?(SOURCES[page])
        { "value" => value, "how" => raw["how"], "page" => page, "url" => url, "excerpt" => excerpt }.compact.merge("value" => value)
      end

      def read_photos(raw)
        add = Array(raw["add"]).filter_map { |p| p.to_h.slice("id", "part").then { { "id" => _1["id"].to_i, "part" => _1["part"].presence_in(PlantPhoto::PARTS) }.compact if _1["id"].to_i.positive? } }
        { "main" => raw["main"].presence&.to_i, "out" => Array(raw["out"]).map(&:to_i).uniq, "add" => add.uniq { _1["id"] }.first(8) }.compact_blank
      end

      def refuse(key, field) = @strict ? raise(Invalid.new(key, field)) : nil
  end
end

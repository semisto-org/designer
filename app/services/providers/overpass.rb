# Questions to OpenStreetMap through the Overpass API, shared by what the 3D
# relief reads from it (Buildings, Roads). The public instance asks for
# modest use and is often busy: an answer is cached a month per extent, one
# question at a time is asked per extent, and a busy moment raises Busy (ask
# again a little later) instead of passing for an empty place.
module Providers
  class Overpass
    class Busy < StandardError; end

    DEFAULT_URL = "https://overpass-api.de/api/interpreter".freeze
    ATTRIBUTION = "© contributeurs OpenStreetMap (ODbL)".freeze
    CACHE_TTL = 30.days
    TIMEOUT = 40
    # Above this, a map is a city district, not a garden: refuse rather than
    # pull tens of thousands of elements.
    MAX_AREA_KM2 = 25

    def initialize(url = nil)
      @url = url.presence || DEFAULT_URL
    end

    # Rows (hashes) kept for an extent: from the cache, else read by the
    # block out of the elements answered to `query`. `topic` names the cache.
    def rows(topic, box, query, &parse)
      key = [ topic, Digest::SHA1.hexdigest(@url)[0, 8], *box ].join("/")
      Rails.cache.read(key) || ask_once(key) { elements(query).filter_map(&parse) }
    end

    def self.box(south:, west:, north:, east:) = [ south, west, north, east ].map { |v| v.to_f.round(5) }

    def self.too_large?(box)
      south, west, north, east = box
      height = (north - south) * 111.32
      width = (east - west) * 111.32 * Math.cos((south + north) / 2 * Math::PI / 180)
      (height * width).abs > MAX_AREA_KM2
    end

    private
      # One question per extent at a time. The warm-up job and the 3D page
      # often ask together (a map just published, a relief just imported):
      # two parallel queries from one server are what the public instance
      # rate-limits, and the loser used to come back empty. The second asker
      # is told to come back instead; by then the answer is in the cache.
      def ask_once(key)
        flag = "#{key}/asking"
        raise Busy, "already asking" if Rails.cache.read(flag)

        Rails.cache.write(flag, true, expires_in: TIMEOUT + 5)
        begin
          rows = yield
          Rails.cache.write(key, rows, expires_in: CACHE_TTL)
          rows
        ensure
          Rails.cache.delete(flag)
        end
      end

      def elements(query)
        body = GeoHttp.get(@url, params: { data: "[out:json][timeout:#{TIMEOUT - 5}];#{query.squish}" }, timeout: TIMEOUT).body
        json = JSON.parse(body)
        # A busy Overpass answers 200 with a `remark` (« runtime error: Query
        # timed out », « out of memory ») and no or part of the elements:
        # never cache that for a month as if the place were empty.
        raise Busy, json["remark"] if json["remark"].to_s.match?(/error|timed out|out of memory/i)

        json.fetch("elements", [])
      rescue GeoHttp::Unavailable, JSON::ParserError, KeyError => e
        raise Busy, e.message
      end
  end
end

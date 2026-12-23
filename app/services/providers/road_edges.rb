# The measured edges of the roads where a region publishes them (Wallonia's
# PICC today), so that the 3D view draws a road at its true width and place
# instead of a usual width along OpenStreetMap's centre line.
#
# Region setting `roads.edges`: the ArcGIS layer of the edge lines (`url`),
# what to keep of it (`where`) and its `attribution`. Nil without one.
module Providers
  class RoadEdges
    class Unavailable < StandardError; end

    CACHE_TTL = 30.days
    PAGE = 2000
    MAX_PAGES = 10

    def self.for(region)
      settings = region&.setting(:roads, :edges)
      settings.is_a?(Hash) && settings["url"].present? ? new(settings) : nil
    end

    attr_reader :attribution

    def initialize(settings)
      @url = settings.fetch("url")
      @where = settings["where"].presence || "1=1"
      @attribution = settings["attribution"]
    end

    # Lines of [lng, lat] points.
    def within(south:, west:, north:, east:)
      box = Overpass.box(south:, west:, north:, east:)
      raise Unavailable, "extent too large" if Overpass.too_large?(box)

      GeoHttp.ensure_allowed!(@url)
      Rails.cache.fetch([ "map_data/road_edges/v1", Digest::SHA1.hexdigest(@url + @where)[0, 8], *box ].join("/"), expires_in: CACHE_TTL) { fetch(box) }
    rescue GeoHttp::Error, JSON::ParserError => e
      raise Unavailable, e.message
    end

    private
      def fetch(box)
        south, west, north, east = box
        lines = []
        MAX_PAGES.times do |page|
          json = JSON.parse(GeoHttp.get("#{@url}/query", timeout: 20, params: {
            f: "json", where: @where, geometry: [ west, south, east, north ].join(","), geometryType: "esriGeometryEnvelope",
            inSR: 4326, outSR: 4326, outFields: "OBJECTID", orderByFields: "OBJECTID", returnGeometry: true, geometryPrecision: 7,
            resultOffset: page * PAGE, resultRecordCount: PAGE
          }).body)
          # ArcGIS says its errors with a 200.
          raise Unavailable, json.dig("error", "message").to_s if json["error"]

          features = json.fetch("features", [])
          features.each { |feature| lines.concat(Array(feature.dig("geometry", "paths")).map { |path| path.map { |point| point.first(2) } }) }
          break unless json["exceededTransferLimit"] && features.any?
        end
        lines
      end
  end
end

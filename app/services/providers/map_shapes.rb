# The shapes of an official map where a region publishes them (the buildings
# and waters of Wallonia's PICC today), for a commune's detailed model.
#
# Region settings `model.buildings` and `model.waters`: the ArcGIS polygon
# layer (`url`), what to keep of it (`where`) and the field that says what
# each shape is (`kind_field`).
module Providers
  class MapShapes
    class Unavailable < StandardError; end

    Shape = Data.define(:id, :kind, :rings)

    PAGE = 2000
    MAX_PAGES = 100
    TIMEOUT = 60
    ATTEMPTS = 3

    def initialize(settings, sleeper: ->(seconds) { sleep(seconds) })
      @url = settings.fetch("url")
      @where = settings["where"].presence || "1=1"
      @kind = settings["kind_field"]
      @sleeper = sleeper
      GeoHttp.ensure_allowed!(@url)
    end

    # Every shape that touches a box, in the box's own coordinates.
    def within(box, srid:)
      found = []
      MAX_PAGES.times do |page|
        json = page_of(box, srid, page)
        features = json.fetch("features", [])
        features.each do |feature|
          attributes = feature.fetch("attributes")
          rings = Array(feature.dig("geometry", "rings")).map { |ring| ring.map { |point| point.first(2) } }
          outlines(rings).each { |own| found << Shape.new(id: attributes["OBJECTID"], kind: attributes[@kind], rings: own) }
        end
        return found.uniq unless json["exceededTransferLimit"] && features.any?
      end
      raise Unavailable, "more than #{MAX_PAGES * PAGE} shapes"
    end

    private
      def page_of(box, srid, page)
        attempt = 0
        begin
          attempt += 1
          json = JSON.parse(GeoHttp.get("#{@url}/query", timeout: TIMEOUT, breaker: false, params: {
            f: "json", where: @where, geometry: box.join(","), geometryType: "esriGeometryEnvelope", inSR: srid, outSR: srid,
            outFields: [ "OBJECTID", @kind ].compact.join(","), orderByFields: "OBJECTID", returnGeometry: true, geometryPrecision: 2,
            resultOffset: page * PAGE, resultRecordCount: PAGE
          }).body)
          # ArcGIS says its errors with a 200.
          raise Unavailable, json.dig("error", "message").to_s if json["error"]
          json
        rescue GeoHttp::Unavailable, JSON::ParserError, Unavailable => e
          raise Unavailable, e.message if attempt >= ATTEMPTS

          @sleeper.call(5 * attempt)
          retry
        end
      end

      # ArcGIS gives outer rings clockwise and holes the other way round.
      def outlines(rings)
        shapes = []
        rings.each do |ring|
          next if ring.size < 4
          clockwise = ring.each_cons(2).sum { |(x1, y1), (x2, y2)| (x2 - x1) * (y2 + y1) }.positive?
          clockwise || shapes.empty? ? shapes << [ ring ] : shapes.last << ring
        end
        shapes
      end
  end
end

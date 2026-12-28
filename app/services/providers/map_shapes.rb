# The shapes of an official map where a region publishes them (the buildings
# and waters of Wallonia's PICC, its streams, the floods it drew), for a
# commune's detailed model and the storms replayed on it.
#
# Region settings `model.buildings`, `model.waters`, `flood.streams`…: the
# ArcGIS layer (`url`), what to keep of it (`where`) and, for polygons, the
# field that says what each shape is (`kind_field`).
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

    # Every polygon that touches a box, in the box's own coordinates.
    def within(box, srid:)
      features(box, srid, [ @kind ].compact).flat_map do |attributes, geometry|
        rings = Array(geometry["rings"]).map { |ring| ring.map { |point| point.first(2) } }
        outlines(rings).map { |own| Shape.new(id: attributes["OBJECTID"], kind: attributes[@kind], rings: own) }
      end.uniq
    end

    # Every point in a box: pairs of what the map says of it (`fields`) and where it is.
    def points(box, srid:, fields:)
      features(box, srid, fields).filter_map { |attributes, geometry| [ attributes, geometry.values_at("x", "y") ] if geometry["x"].is_a?(Numeric) }
    end

    # Every line that touches a box: pairs of what the map says of it
    # (`fields`) and its points.
    def lines(box, srid:, fields:)
      features(box, srid, fields).flat_map do |attributes, geometry|
        Array(geometry["paths"]).map { |path| [ attributes, path.map { |point| point.first(2) } ] }
      end
    end

    private
      def features(box, srid, fields)
        found = []
        MAX_PAGES.times do |page|
          json = page_of(box, srid, fields, page)
          own = json.fetch("features", [])
          own.each { |feature| found << [ feature.fetch("attributes"), feature["geometry"] || {} ] }
          return found unless json["exceededTransferLimit"] && own.any?
        end
        raise Unavailable, "more than #{MAX_PAGES * PAGE} shapes"
      end

      def page_of(box, srid, fields, page)
        attempt = 0
        begin
          attempt += 1
          json = JSON.parse(GeoHttp.get("#{@url}/query", timeout: TIMEOUT, breaker: false, params: {
            f: "json", where: @where, geometry: box.join(","), geometryType: "esriGeometryEnvelope", inSR: srid, outSR: srid,
            outFields: [ "OBJECTID", *fields ].join(","), orderByFields: "OBJECTID", returnGeometry: true, geometryPrecision: 2,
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

# The roads and tracks on and around a map's place, in figures, for an AI
# (MCP get_site_data, topic `roads`): where a lorry of trees or mulch can
# come in, and which side a hedge has to screen from traffic. From
# OpenStreetMap; the nearest come first, the ways that continue one another
# under the same name and kind counted as one road.
module Relief
  class RoadsReport
    NEAREST = 20
    METRES = 111_320
    COMPASS = BuildingsReport::COMPASS

    def initialize(map)
      @map = map
    end

    def as_json(*)
      bounds = Relief::BuildingsReport.new(@map).extent
      return { available: false, reason: "no_boundary" } unless bounds

      roads = Providers::Roads.build.within(**bounds)
      { available: true, source: "openstreetmap", attribution: Providers::Roads::ATTRIBUTION, count: roads.size,
        nearest: roads.reject(&:tunnel).group_by { |road| road.name || road.ref ? [ road.kind, road.name, road.ref ] : road.id }
                      .values.map { |ways| describe(ways) }.sort_by { _1[:distance_m] || 0 }.first(NEAREST) }
    rescue Providers::Roads::Unavailable
      { available: false, reason: "unavailable" }
    end

    private
      def describe(ways)
        first = ways.first
        { kind: first.kind, name: first.name, ref: first.ref, surface: ways.filter_map(&:surface).first,
          maxspeed_kmh: ways.filter_map(&:maxspeed).max, width_m: ways.filter_map(&:width).max, lanes: ways.filter_map(&:lanes).max }
          .merge(nearest_point(ways)).compact
      end

      # From the place's outline (0 when the road crosses it or runs along it), else its centre.
      def nearest_point(ways)
        return {} unless origin

        distance, x, y = ways.flat_map { |way| way.points.map { local(_1) }.each_cons(2).to_a }
                             .flat_map { |a, b| outline.map { |p| toward(p, a, b) } }.min_by(&:first)
        bearing = (Math.atan2(x, y) * 180 / Math::PI) % 360
        { distance_m: distance.round, direction: COMPASS[((bearing + 22.5) / 45).floor % 8] }
      end

      # Distance from `p` to the segment a–b, and the point of it that is nearest.
      def toward(p, a, b)
        dx, dy = b[0] - a[0], b[1] - a[1]
        length = dx**2 + dy**2
        t = length.zero? ? 0 : (((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length).clamp(0, 1)
        x, y = a[0] + dx * t, a[1] + dy * t
        [ Math.hypot(p[0] - x, p[1] - y), x, y ]
      end

      # The outline as points every 5 m or so, local metres.
      def outline
        @outline ||= begin
          rings = outer_rings
          rings.empty? ? [ [ 0, 0 ] ] : rings.flat_map do |ring|
            ring.map { local(_1) }.each_cons(2).flat_map do |a, b|
              steps = [ (Math.hypot(b[0] - a[0], b[1] - a[1]) / 5).ceil, 1 ].max
              (0...steps).map { |i| [ a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps ] }
            end
          end
        end
      end

      def outer_rings
        boundary = @map.boundary or return []
        polygons = boundary.respond_to?(:exterior_ring) ? [ boundary ] : boundary.to_a
        polygons.map { |polygon| polygon.exterior_ring.points.map { [ _1.x, _1.y ] } }
      end

      def local((lng, lat))
        [ (lng - origin[0]) * METRES * Math.cos(origin[1] * Math::PI / 180), (lat - origin[1]) * METRES ]
      end

      def origin
        @origin ||= (point = @map.boundary&.centroid || @map.center) && [ point.x, point.y ]
      end
  end
end

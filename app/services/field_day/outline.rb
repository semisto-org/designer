module FieldDay
  # The line of a work as the map draws it, which is the one to stake: a path
  # whose bends are rounded (`rounded`) is set out along its curve, not along
  # the few points it was clicked with. Twin of roundedGeometry in
  # app/frontend/map/zones/zones.ts: change both together.
  class Outline
    ROUNDING_DEFAULT = 3
    M_PER_DEG = 111_320.0
    STEPS = 6
    STEPS_MAX = 24
    # A turn sharper than this is a corner one marks with a stake of its own.
    CORNER_DEG = 28

    attr_reader :points, :closed

    # nil for a point or an empty shape.
    def self.of(feature)
      geometry = feature.geometry or return
      type = geometry.geometry_type.type_name
      case type
      when "LineString" then new(xy(geometry.points), closed: false, properties: feature.properties)
      when "MultiLineString"
        longest = geometry.max_by { |line| line.points.each_cons(2).sum { |a, b| Geodesy.distance([ a.x, a.y ], [ b.x, b.y ]) } }
        longest && new(xy(longest.points), closed: false, properties: feature.properties)
      when "Polygon" then new(xy(geometry.exterior_ring.points)[0..-2], closed: true, properties: feature.properties)
      when "MultiPolygon"
        largest = geometry.max_by { |polygon| polygon.exterior_ring.points.size }
        largest && new(xy(largest.exterior_ring.points)[0..-2], closed: true, properties: feature.properties)
      end
    end

    def self.xy(points) = points.map { |p| [ p.x, p.y ] }

    def initialize(points, closed:, properties: {})
      @closed = closed
      points = points.chunk_while { |a, b| a == b }.map(&:first)
      @rounded = properties.to_h["rounded"] == true && points.size >= 3
      @points = @rounded ? soften(points, level(properties)) : points
    end

    def rounded? = @rounded

    # [lng, lat] with the first point again at the end of a closed one.
    def path = @path ||= closed ? [ *points, points.first ] : points

    # Metres from the start to each point of the path.
    def chainage
      @chainage ||= path.each_cons(2).reduce([ 0.0 ]) { |sum, (a, b)| sum << (sum.last + Geodesy.distance(a, b)) }
    end

    def length = chainage.last

    # The position so many metres along the path.
    def at(metres)
      metres = metres.clamp(0, length)
      i = [ (chainage.bsearch_index { _1 >= metres } || chainage.size - 1), 1 ].max
      from, to = chainage[i - 1], chainage[i]
      share = to > from ? (metres - from) / (to - from) : 0
      a, b = path[i - 1], path[i]
      [ a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share ]
    end

    # The stretch of the path between two distances along it.
    def between(from, to)
      [ at(from), *path.each_index.select { chainage[_1] > from && chainage[_1] < to }.map { path[_1] }, at(to) ]
    end

    # [metres from the line, metres along it] of a position beside it.
    def foot(position)
      path.each_cons(2).each_with_index.map do |(a, b), i|
        dx, dy = Geodesy.offset(a, b)
        px, py = Geodesy.offset(a, position)
        square = dx * dx + dy * dy
        t = square.positive? ? ((px * dx + py * dy) / square).clamp(0, 1) : 0
        [ Math.hypot(px - dx * t, py - dy * t), chainage[i] + Math.sqrt(square) * t ]
      end.min
    end

    # Where along the path it turns sharply (metres), its two ends left out.
    def corners
      return [] if rounded?

      indexes = closed ? (0...points.size) : (1...(points.size - 1))
      indexes.filter_map do |i|
        before, at, after = points[i - 1], points[i], points[(i + 1) % points.size]
        turn = (Geodesy.bearing(at, after) - Geodesy.bearing(before, at) + 540) % 360 - 180
        chainage[i] if turn.abs > CORNER_DEG
      end
    end

    private
      def level(properties)
        raw = properties["rounding"]
        raw.is_a?(Numeric) ? raw.round.clamp(1, 10) : ROUNDING_DEFAULT
      end

      def soften(points, level)
        share = 0.05 * level
        cap = 3 * (level / ROUNDING_DEFAULT.to_f)**2
        kx = Math.cos(points[0][1] * Math::PI / 180) * M_PER_DEG
        metres = ->(p, q) { Math.hypot((q[0] - p[0]) * kx, (q[1] - p[1]) * M_PER_DEG) }
        toward = ->(v, p, d, len) { [ v[0] + (p[0] - v[0]) * d / len, v[1] + (p[1] - v[1]) * d / len ] }
        n = points.size
        points.each_with_index.flat_map do |v, i|
          next [ v ] if !closed && (i.zero? || i == n - 1)

          before, after = points[i - 1], points[(i + 1) % n]
          lp, ln = metres.(v, before), metres.(v, after)
          r = [ share * [ lp, ln ].min, cap ].min
          next [ v ] unless r.positive?

          a, b = toward.(v, before, r, lp), toward.(v, after, r, ln)
          steps = [ STEPS_MAX, [ STEPS, r.ceil ].max ].min
          (0..steps).map do |s|
            t = s / steps.to_f
            u = 1 - t
            [ 0, 1 ].map { |k| u * u * a[k] + 2 * u * t * v[k] + t * t * b[k] }
          end
        end
      end
  end
end

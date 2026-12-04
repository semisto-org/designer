module Relief
  # Where a pond, a basin, a wetland or a dry pond will overflow: the lowest
  # ground along its outline, read on the map's relief every metre. Water
  # always leaves by there first, unless a spillway (`spillway` element, a
  # point within 2 m of the outline) is set lower or at the same level: then
  # the spillway is the outlet, the place to line with stones so the bank
  # does not wash away.
  #
  #   Relief::OverflowPoint.new(map, pond).call
  #   # => { point: [4.95, 50.3], groundM: 212.4, rimHighM: 213.1, outlet: "low_point",
  #   #      spillway: { id: 8, point: [...], groundM: 212.9, aboveLowM: 0.5 } }
  #
  # nil when the element is not a drawn pond or the relief is missing.
  class OverflowPoint
    KINDS = %w[pond basin wetland dry_pond].freeze
    STEP_M = 1.0
    MAX_SAMPLES = 2000
    SNAP_M = 2.0
    # A spillway this close above the low point still takes the water
    # (the relief's noise and a hand-trimmed notch).
    TOLERANCE_M = 0.1

    def self.applies?(feature)
      KINDS.include?(feature.kind) && feature.geometry&.geometry_type&.type_name == "Polygon"
    end

    def initialize(map, feature)
      @map = map
      @feature = feature
    end

    def call
      return nil unless self.class.applies?(@feature) && heights

      samples = ring_samples.filter_map do |lng, lat|
        z = heights.at(lng, lat)
        [ lng, lat, z ] if z
      end
      return nil if samples.empty?

      low = samples.min_by(&:last)
      spill = spillway
      spill_ground = spill && heights.at(*spill.geometry.coordinates)
      outlet = spill_ground && spill_ground <= low[2] + TOLERANCE_M ? "spillway" : "low_point"
      {
        point: [ low[0].round(7), low[1].round(7) ], groundM: low[2].round(2), rimHighM: samples.map(&:last).max.round(2),
        outlet:,
        spillway: spill && { id: spill.id, point: spill.geometry.coordinates.map { _1.round(7) },
                             groundM: spill_ground&.round(2), aboveLowM: spill_ground && (spill_ground - low[2]).round(2) }
      }
    end

    private
      def heights
        return @heights if defined?(@heights)
        terrain = @map.terrain
        @heights = terrain&.ready? && terrain.grid.attached? ? Heights.new(terrain) : nil
      end

      # Points every STEP_M metres along the outer ring (a flat-earth step,
      # fine for a pond's size).
      def ring_samples
        ring = @feature.geometry.exterior_ring.points.map { [ _1.x, _1.y ] }
        lat = ring.first[1]
        m_per_lng = 111_320.0 * Math.cos(lat * Math::PI / 180)
        m_per_lat = 110_540.0
        perimeter = ring.each_cons(2).sum { |a, b| Math.hypot((b[0] - a[0]) * m_per_lng, (b[1] - a[1]) * m_per_lat) }
        step = [ STEP_M, perimeter / MAX_SAMPLES ].max
        ring.each_cons(2).flat_map do |a, b|
          length = Math.hypot((b[0] - a[0]) * m_per_lng, (b[1] - a[1]) * m_per_lat)
          n = [ (length / step).ceil, 1 ].max
          (0...n).map { |k| [ a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n ] }
        end
      end

      # The spillway set on this outline: the nearest within SNAP_M of it.
      def spillway
        @map.features.where(status: "active", kind: "spillway").where("ST_GeometryType(geometry) = 'ST_Point'")
          .where("ST_DWithin(geometry::geography, ST_Boundary((SELECT geometry FROM map_features WHERE id = ?))::geography, ?)", @feature.id, SNAP_M)
          .order(Arel.sql(MapFeature.sanitize_sql_array([ "ST_Distance(geometry::geography, ST_Boundary((SELECT geometry FROM map_features WHERE id = ?))::geography)", @feature.id ])))
          .first
      end
  end
end

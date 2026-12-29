module FieldDay
  # The two things already standing on the land that a work is set out from:
  # the corner of a building, an old tree, the end of a wall, a boundary
  # stone. Never something that is only planned, to be taken away, or that
  # nobody said was built: a stake measured from it would be measured from
  # nothing.
  #
  # Two tapes cross well when they come from two different sides: the pair
  # chosen is the one that keeps every stake far from the line that joins
  # the two points, within the length of a tape, and in sight of both.
  class FixedPoints
    # `key`: « 430 » or « 430:2 », the element and the corner of its outline.
    Point = Data.define(:key, :feature_id, :kind, :label, :lng, :lat) do
      def position = [ lng, lat ]
      def as_json(*) = { key:, featureId: feature_id, kind:, label:, lng:, lat: }
    end

    # A roll of tape people own, and the longest one can still pull straight.
    TAPE_M = 30
    LONGEST_TAPE_M = 50
    # Beyond, nobody walks there with a tape.
    REACH_M = 120
    # Two tapes that meet at a sharper angle than this place a stake badly.
    WEAK_DEG = 25
    CONSIDERED = 26
    SIDES = %w[north north_east east south_east south south_west west north_west].freeze

    def initialize(map)
      @map = map
    end

    # Every fixed thing within reach of the stakes, the nearest first.
    def near(stakes)
      all.map { |point| [ point, stakes.map { Geodesy.distance(_1, point.position) }.min ] }
        .select { |_, metres| metres <= REACH_M }.sort_by(&:last).map(&:first)
    end

    def find(key) = all.find { _1.key == key.to_s }

    # The best two for these stakes: [a, b], one of them or both nil.
    def choose(stakes)
      candidates = near(stakes).first(CONSIDERED)
      return candidates.first(2).then { |a, b| [ a, b ] } if candidates.size < 2

      views = candidates.to_h { |point| [ point, stakes.map { |stake| view(stake, point) } ] }
      a, b = candidates.combination(2).min_by { |pair| cost(*pair, views, stakes) }
      # First the one nearest to the first stake: where the day starts.
      Geodesy.distance(stakes.first, a.position) <= Geodesy.distance(stakes.first, b.position) ? [ a, b ] : [ b, a ]
    end

    # The angle at which the two tapes meet at a stake, 0 to 90 degrees.
    def self.crossing(stake, a, b)
      turn = (Geodesy.bearing(stake, a) - Geodesy.bearing(stake, b)).abs % 180
      [ turn, 180 - turn ].min
    end

    # A wall of a building stands between the stake and the point.
    def hidden?(stake, point) = view(stake, point)[:hidden]

    private
      def all
        @all ||= told_apart(standing.flat_map { |feature| points_of(feature) })
      end

      # Three old apple trees under one name: each by the side it is on, or its number.
      def told_apart(points)
        points.group_by(&:label).values.flat_map do |same|
          next same if same.one?
          centre = [ same.sum(&:lng) / same.size, same.sum(&:lat) / same.size ]
          named = same.map { |p| p.with(label: I18n.t("field_day.fixed.among", name: p.label, side: side_of(centre, p.position))) }
          named.uniq(&:label).size == same.size ? named : same.each_with_index.map { |p, i| p.with(label: "#{p.label} (#{i + 1})") }
        end
      end

      def side_of(centre, position) = I18n.t("field_day.fixed.sides.#{SIDES[(Geodesy.bearing(centre, position) / 45.0).round % 8]}")

      def standing
        existing = @map.features.active.on_the_ground.where(layer: "existing", kind: %w[building existing_tree wall boundary_stone])
        built = @map.features.active.on_the_ground.where(layer: "structures", kind: MapFeature::BUILDING_KINDS).where("map_features.properties ? 'built_on'")
        existing.or(built).order(:id).reject { |f| f.geometry.nil? || f.to_remove? || f.properties["keep"] == false }
      end

      def points_of(feature)
        case feature.geometry.geometry_type.type_name
        when "Point"
          [ point(feature, feature.id.to_s, [ feature.geometry.x, feature.geometry.y ], name_of(feature)) ]
        when "LineString"
          ends = [ 0, feature.geometry.points.size - 1 ]
          ends.map { |i| p = feature.geometry.points[i]; point(feature, "#{feature.id}:#{i}", [ p.x, p.y ], nil) }
            .then { |pair| name_sides(feature, pair, "wall_end") }
        when "Polygon", "MultiPolygon"
          name_sides(feature, corners(feature), "corner")
        else []
        end
      end

      def point(feature, key, (lng, lat), label)
        Point.new(key:, feature_id: feature.id, kind: feature.kind, label:, lng: lng.round(8), lat: lat.round(8))
      end

      # The corners one can touch: where two walls meet, not a point along one.
      def corners(feature)
        ring = Outline.of(feature)&.points or return []
        ring.each_with_index.filter_map do |at, i|
          before, after = ring[i - 1], ring[(i + 1) % ring.size]
          turn = (Geodesy.bearing(at, after) - Geodesy.bearing(before, at) + 540) % 360 - 180
          point(feature, "#{feature.id}:#{i}", at, nil) if turn.abs > 30
        end
      end

      # « Coin sud-est »: each corner by the side it is on. Of two corners on
      # the same side, only the farther out keeps the name.
      def name_sides(feature, points, word)
        return [] if points.empty?

        centre = [ points.sum(&:lng) / points.size, points.sum(&:lat) / points.size ]
        points.group_by { |p| SIDES[(Geodesy.bearing(centre, p.position) / 45.0).round % 8] }.map do |side, same|
          corner = same.max_by { Geodesy.distance(centre, _1.position) }
          corner.with(label: I18n.t("field_day.fixed.#{word}", side: I18n.t("field_day.fixed.sides.#{side}"), name: name_of(feature)))
        end
      end

      def name_of(feature)
        name = feature.name.to_s.strip.presence
        species = (feature.properties["species"].to_s.strip.presence if feature.kind == "existing_tree")
        name || species || I18n.t("editor.kinds.#{feature.kind}", default: feature.kind.humanize)
      end

      def view(stake, point)
        @views ||= {}
        @views[[ stake, point.key ]] ||= { metres: Geodesy.distance(stake, point.position), hidden: walls.any? { |wall| crosses?(stake, point, wall) } }
      end

      # The walls of every building standing: [feature id, corner index, from, to].
      def walls
        @walls ||= standing.select { MapFeature::BUILDING_KINDS.include?(_1.kind) }.flat_map do |building|
          ring = Outline.of(building)&.points.to_a
          ring.each_index.map { |i| [ building.id, i, (i + 1) % ring.size, ring[i], ring[(i + 1) % ring.size] ] }
        end
      end

      # The tape would go through a wall; the two walls that meet at the
      # corner itself do not count, the tape touches them.
      def crosses?(stake, point, (id, from, to, a, b))
        corner = point.key.split(":").last.to_i if point.feature_id == id && point.key.include?(":")
        return false if corner && [ from, to ].include?(corner)

        side = ->(p, q, r) { (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) }
        at = point.position
        (side.(stake, at, a) * side.(stake, at, b)).negative? && (side.(a, b, stake) * side.(a, b, at)).negative?
      end

      # How far off a pair would set the stakes (m): what a tape misreads,
      # more when it is long and sags, spread wider as the two tapes close on
      # each other; and a tape does not go through a house.
      def cost(a, b, views, stakes)
        off = stakes.each_index.map do |i|
          angle = self.class.crossing(stakes[i], a.position, b.position)
          seen = [ views[a][i], views[b][i] ]
          Math.hypot(*seen.map { misread(_1[:metres]) }) / [ Math.sin(angle * Geodesy::RAD), 0.05 ].max + 2 * seen.count { _1[:hidden] }
        end
        # A stake on each side of the line that joins them could be set on the wrong one.
        sides = stakes.map { |s| (b.lng - a.lng) * (s[1] - a.lat) - (b.lat - a.lat) * (s[0] - a.lng) }
        both = sides.any?(&:positive?) && sides.any?(&:negative?) ? 0.15 : 0
        # A corner is a sharper mark than a trunk; two different things check each other better than two corners of one.
        off.sum / off.size + off.max / 2 + both + 0.01 * [ a, b ].count { _1.kind == "existing_tree" } + (a.feature_id == b.feature_id ? 0.04 : 0)
      end

      def misread(metres)
        0.02 + 0.002 * metres + 0.004 * [ metres - TAPE_M, 0 ].max + 0.01 * [ metres - LONGEST_TAPE_M, 0 ].max
      end
  end
end

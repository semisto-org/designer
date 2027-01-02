module FieldDay
  # The two things already standing on the land that a work is set out from:
  # the corner of a building, an old tree, the end of a wall, a boundary
  # stone. Never something that is only planned, to be taken away, or that
  # nobody said was built: a stake measured from it would be measured from
  # nothing.
  #
  # The pair chosen is first the one a tape reaches: 50 m from both to as many
  # stakes as there can be, 30 m if possible, with the two tapes crossing well
  # enough. An elegant angle at 80 m helps nobody. What is still too far is
  # measured from stakes already driven in (Tapes).
  class FixedPoints
    # `key`: « 430 » or « 430:2 », the element and the corner of its outline.
    # `radius`: of a trunk whose girth is known (m), the tape is hooked on its
    # bark; `trunk`: it is one. `stake`: the number of a stake one measures from.
    Point = Data.define(:key, :feature_id, :kind, :label, :lng, :lat, :radius, :stake) do
      def self.of_stake(number, (lng, lat))
        new(key: "stake-#{number}", feature_id: nil, kind: "stake", label: I18n.t("field_day.fixed.stake", n: number), lng:, lat:, stake: number)
      end

      def initialize(radius: nil, stake: nil, **) = super
      def position = [ lng, lat ]
      def trunk? = kind == "existing_tree"
      # What a tape hooked on it reads, held level, when its middle is so far.
      def from_bark(metres) = [ metres - radius.to_f, 0 ].max
      def as_json(*) = { key:, featureId: feature_id, kind:, label:, lng:, lat:, radius: radius&.round(3), trunk: (true if trunk?) }.compact
    end

    # A roll of tape people own, and the longest one can still pull straight.
    TAPE_M = 30
    LONGEST_TAPE_M = 50
    # Two things one step apart say nothing of where a stake goes.
    SHORTEST_TAPE_M = 0.5
    # Beyond, nobody walks there with a tape.
    REACH_M = 120
    # Two tapes that meet at a sharper angle than this place a stake badly.
    WEAK_DEG = 25
    # And at a sharper one than this, not at all.
    LEAST_DEG = 12
    CONSIDERED = 26
    SIDES = %w[north north_east east south_east south south_west west north_west].freeze

    def initialize(map, heights: nil)
      @map = map
      @heights = heights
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
      a, b = candidates.combination(2).min_by { |pair| [ *served(*pair, views, stakes), cost(*pair, views, stakes) ] }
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

    # { metres: of tape pulled tight, bearing:, hidden: } from a stake to a point.
    def view(stake, point)
      @views ||= {}
      @views[[ stake, point.key ]] ||= begin
        flat = point.from_bark(Geodesy.distance(stake, point.position))
        { metres: Math.hypot(flat, climb(stake, point.position)), bearing: Geodesy.bearing(stake, point.position), hidden: walls.any? { |wall| crosses?(stake, point, wall) } }
      end
    end

    # What a tape misreads (m): more when it is long and sags.
    def misread(metres)
      0.02 + 0.002 * metres + 0.004 * [ metres - TAPE_M, 0 ].max + 0.01 * [ metres - LONGEST_TAPE_M, 0 ].max
    end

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
        built = @map.features.active.on_the_ground.where(layer: "structures", kind: [ *MapFeature::BUILDING_KINDS, "fence" ]).where("map_features.properties ? 'built_on'")
        existing.or(built).order(:id).reject { |f| f.geometry.nil? || f.to_remove? || f.properties["keep"] == false }
      end

      def points_of(feature)
        case feature.geometry.geometry_type.type_name
        when "Point"
          [ point(feature, feature.id.to_s, [ feature.geometry.x, feature.geometry.y ], name_of(feature)).with(radius: radius_of(feature)) ]
        when "LineString"
          line = feature.geometry.points.map { |p| [ p.x, p.y ] }
          ends = [ 0, line.size - 1 ].map { |i| point(feature, "#{feature.id}:#{i}", line[i], nil) }
          name_sides(feature, ends, "wall_end") + name_sides(feature, bends(feature, line), "corner", of: line)
        when "Polygon", "MultiPolygon"
          name_sides(feature, corners(feature), "corner", of: Outline.of(feature)&.points)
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

      # The corner posts of a fence, the angles of a wall.
      def bends(feature, line)
        (1...(line.size - 1)).filter_map do |i|
          turn = (Geodesy.bearing(line[i], line[i + 1]) - Geodesy.bearing(line[i - 1], line[i]) + 540) % 360 - 180
          point(feature, "#{feature.id}:#{i}", line[i], nil) if turn.abs > 30
        end
      end

      # Half as wide as it is round, when somebody measured it.
      def radius_of(feature)
        round = feature.properties["trunk_circumference_cm"]
        round.to_f / 100 / (2 * Math::PI) if feature.kind == "existing_tree" && round.is_a?(Numeric) && round.positive?
      end

      # « Coin sud-est »: each corner by the side it is on. Of two corners on
      # the same side, only the farther out keeps the name. A corner is on a
      # side of the whole wall or fence (`of`, all its points), be it its only
      # one; and of a long barn as of a square one, as wide as it is long.
      def name_sides(feature, points, word, of: nil)
        return [] if points.empty?

        (west, east), (south, north) = (of || points.map(&:position)).transpose.map(&:minmax)
        centre = [ (west + east) / 2, (south + north) / 2 ]
        side_at = lambda do |position|
          dx, dy = Geodesy.offset(centre, position)
          if of
            wide, deep = Geodesy.offset([ west, south ], [ east, north ])
            dx, dy = dx / [ wide, 1e-6 ].max, dy / [ deep, 1e-6 ].max
          end
          SIDES[(Math.atan2(dx, dy) / Geodesy::RAD / 45.0).round % 8]
        end
        points.group_by { |p| side_at.(p.position) }.map do |side, same|
          corner = same.max_by { Geodesy.distance(centre, _1.position) }
          corner.with(label: I18n.t("field_day.fixed.#{word}", side: I18n.t("field_day.fixed.sides.#{side}"), name: name_of(feature)))
        end
      end

      def name_of(feature)
        name = feature.name.to_s.strip.presence
        species = (feature.properties["species"].to_s.strip.presence if feature.kind == "existing_tree")
        name || species || I18n.t("editor.kinds.#{feature.kind}", default: feature.kind.humanize)
      end

      def climb(a, b)
        from, to = [ a, b ].map { height(_1) }
        from && to ? to - from : 0
      end

      def height(position) = (@height ||= {}).fetch(position) { @height[position] = @heights&.between(*position) }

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

      # How many stakes a pair serves, the better the lower: with a 50 m tape
      # and a good angle, then with a 30 m one, then at any angle at all.
      def served(a, b, views, stakes)
        ranks = stakes.each_index.reject { |i| views[a][i][:hidden] || views[b][i][:hidden] }
        within = ->(i, metres) { [ a, b ].all? { views[_1][i][:metres] <= metres } }
        near = ranks.select { within.(_1, LONGEST_TAPE_M) }
        angles = near.to_h { |i| [ i, self.class.crossing(stakes[i], a.position, b.position) ] }
        good = near.select { angles[_1] >= WEAK_DEG }
        [ -good.size, -good.count { within.(_1, TAPE_M) }, -near.count { angles[_1] >= LEAST_DEG } ]
      end

      # How far off a pair would set the stakes (m): what a tape misreads,
      # spread wider as the two tapes close on each other; and a tape does not
      # go through a house.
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
  end
end

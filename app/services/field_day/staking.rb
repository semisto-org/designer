module FieldDay
  # A work set out on the land: numbered stakes along a swale, a ditch, a
  # path or a hedge, around a pond, at the corners of a shelter, or one per
  # tree of a row; for each one the length of tape from two fixed things
  # (FixedPoints), its level against stake 1 and how far along the line it is.
  #
  # Distances are those of PostGIS on ::geography, on the flat: a tape held
  # level. Pulled tight down the slope it reads a little more (`taut`).
  # Levels come from the relief, which is only so sure (Relief::Tolerance):
  # the page says it, and what to check with an A-frame or a hose.
  #
  #   FieldDay::Staking.new(map, features: [ swale ]).as_json
  class Staking
    SPACINGS = [ 2, 3, 5, 10 ].freeze
    MOST = 24
    LAYERS = %w[water access structures plants animals drawings].freeze
    # An outline with no more corners than this is set out by its corners.
    MOST_CORNERS = 8
    # A saved stake farther than this from the line stood on another line.
    STRAYED_M = 0.1
    # Under this, a tape pulled down the slope reads the same as one held level (m).
    TAUT_M = 0.03
    KEY = "staking".freeze

    Stake = Struct.new(:position, :along, :role, :feature_id, :label, keyword_init: true)

    attr_reader :map, :features

    # Can this element be staked out? Not what already stands, not a note,
    # and never a pipe or a cable: those plans stay in the app.
    def self.applies_to?(feature)
      LAYERS.include?(feature.layer) && feature.status == "active" && feature.geometry.present?
    end

    # The same from the ids of a request: elements of this map only.
    def self.for(map, ids:, **)
      ids = Array(ids).flat_map { _1.to_s.split(",") }.map(&:to_i).uniq.first(MOST)
      found = map.features.active.where(id: ids).index_by(&:id).values_at(*ids).compact
      raise Error, I18n.t("field_day.errors.not_found") if found.empty?
      new(map, features: found, **)
    end

    # `fixed`: keys of FixedPoints chosen by the person, nil for ours.
    def initialize(map, features:, fixed: nil, spacing: nil)
      @map = map
      @features = features
      @asked_fixed = Array(fixed).compact_blank.map(&:to_s)
      @asked_spacing = spacing.presence&.to_i
      raise Error, I18n.t("field_day.errors.not_stakeable") unless features.any? && features.all? { self.class.applies_to?(_1) }
      raise Error, I18n.t("field_day.errors.one_at_a_time") if features.size > 1 && !features.all? { point?(_1) }
    end

    def feature = features.first

    def shape
      @shape ||= if point?(feature) then "points"
      elsif !outline.closed then "line"
      elsif square_cut? then "corners"
      else "outline"
      end
    end

    def spacing
      @spacing ||= begin
        own = SPACINGS.include?(@asked_spacing) ? @asked_spacing : saved&.fetch("spacing", nil)
        length = shape == "points" ? 0 : outline.length
        chosen = SPACINGS.include?(own) ? own : (length > 24 && shape == "line" ? 5 : 3)
        # A very long line keeps its number of stakes: they stand farther apart.
        SPACINGS.find { |step| step >= chosen && length / step <= MOST - 1 } || (length / (MOST - 1)).ceil
      end
    end

    def stakes = @stakes ||= kept || placed

    # The stakes of the page already taken outside still stand on the line.
    def kept? = stakes && @kept == true

    # Taken outside, then the line was moved: the paper no longer says true.
    def changed? = stakes && @changed == true

    def fixed
      @fixed ||= begin
        wanted = @asked_fixed.presence || (Array(saved&.fetch("fixed", nil)) if kept?)
        chosen = Array(wanted).filter_map { finder.find(_1) }.first(2)
        chosen.size == 2 && chosen[0] != chosen[1] ? chosen : finder.choose(positions)
      end
    end

    def others
      @others ||= finder.near(positions).first(40)
    end

    def tolerance = @tolerance ||= Relief::Tolerance.for(map)

    # The ground read between the nodes of the relief, nil without one.
    def heights
      return @heights if defined?(@heights)
      terrain = map.terrain
      @heights = terrain&.ready? && terrain.grid.attached? ? Relief::Heights.new(terrain) : nil
    end

    def label
      return MapFeature.labels_for(features)[feature.id] if features.one?
      I18n.t("field_day.staking.several", count: features.size, name: MapFeature.labels_for([ feature ])[feature.id])
    end

    # The line has to be level: a swale, a keyline, a contour hedge bank.
    def level_line? = shape == "line" && %w[swale keyline fascine hedge_bank half_moon].include?(feature.kind)

    # Highest minus lowest stake (m), nil without a relief.
    def drop = known_levels.size > 1 ? (known_levels.max - known_levels.min).round(2) : nil

    # The number of the stake that stands lowest, nil without a relief.
    def lowest = levels.each_index.select { levels[_1] }.min_by { levels[_1] }&.succ

    # First to last along a line: how far the water, or the walker, goes down.
    def fall = levels.first && levels.last && shape == "line" ? (levels.last - levels.first).round(2) : nil

    # { stake number => height against stake 1 } where the relief knows.
    def levels = @levels ||= positions.map { heights&.between(*_1) }

    def as_json(*)
      {
        features: features.map { |f| { id: f.id, kind: f.kind, layer: f.layer, planned: f.planned?, lockVersion: f.lock_version } },
        label:, shape:, spacing:, spacings: SPACINGS, rounded: shape != "points" && outline.rounded?,
        stakes: rows, fixed: fixed_json, candidates: others.map(&:as_json),
        length: total(:along), ground: total(:ground), drop:, fall:, levelLine: level_line?,
        diagonals:, tolerance: tolerance&.as_json,
        kept: kept?, changed: changed?, takenOn: saved&.fetch("on", nil), seen: (saved&.fetch("seen", nil) if kept?)
      }.compact
    end

    # What « Je l'emporte » keeps on the element, so that the stakes of the
    # paper keep their numbers and their two fixed points until one is back.
    # Ids and the work's own stakes only: a public view learns nothing more.
    def to_property(on: Date.current)
      { "on" => on.iso8601, "spacing" => spacing, "fixed" => fixed.compact.map(&:key), "stakes" => positions.map { |p| p.map { _1.round(8) } } }
    end

    # The table as the notes of a task, one stake per line.
    def to_text
      a, b = fixed
      lines = [ I18n.t("field_day.text.intro", count: rows.size, spacing:) ]
      lines << I18n.t("field_day.text.fixed", a: a.label, b: b.label, metres: metres(Geodesy.distance(a.position, b.position))) if a && b
      rows.each do |row|
        parts = [ row[:label], row[:a] && "A #{metres(row[:a][:m])}", row[:b] && "B #{metres(row[:b][:m])}",
                  row[:level] && I18n.t("field_day.text.level", level: signed(row[:level])) ].compact
        lines << "#{row[:n]}. #{parts.join(' · ')}"
      end
      lines << I18n.t("field_day.text.tolerance", cm: tolerance.centimetres) if tolerance
      lines.join("\n").truncate(Task::NOTES_MAX_LENGTH)
    end

    def metres(value) = "#{ActiveSupport::NumberHelper.number_to_rounded(value, precision: 2, separator: ',', delimiter: ' ')} m"

    private
      def point?(feature) = feature.geometry.geometry_type.type_name == "Point"

      def outline = @outline ||= Outline.of(feature) || raise(Error, I18n.t("field_day.errors.not_stakeable"))

      # A shelter, a bed, a terrace: straight sides and few corners.
      def square_cut?
        !outline.rounded? && outline.corners.size == outline.points.size && outline.points.size.between?(3, MOST_CORNERS)
      end

      def saved
        return @saved if defined?(@saved)
        value = features.one? && feature.properties[KEY]
        @saved = value.is_a?(Hash) && value["stakes"].is_a?(Array) ? value : nil
      end

      # Another spacing asks for new stakes; the same line keeps its own.
      def kept
        return nil if saved.nil? || shape == "points" || (@asked_spacing && @asked_spacing != saved["spacing"])

        feet = saved["stakes"].map { |at| outline.foot(at) if at.is_a?(Array) && at.size == 2 && at.all?(Numeric) }
        whole = feet.size >= 2 && feet.all? && feet.all? { _1[0] <= STRAYED_M } && reaches_the_ends?(feet)
        @changed = !whole
        return nil unless whole

        @kept = true
        saved["stakes"].each_with_index.map { |at, i| Stake.new(position: at, along: feet[i][1], role: nil) }.tap { name_roles(_1) }
      end

      def reaches_the_ends?(feet)
        outline.closed || (feet.first[1] <= STRAYED_M * 2 && outline.length - feet.last[1] <= STRAYED_M * 2)
      end

      def placed
        case shape
        when "points" then one_each
        when "corners" then corner_marks.map { |along| stake(along, "corner") }.tap { _1.first.role = "lowest" if feature.layer == "water" && heights }
        when "outline"
          count = (outline.length / spacing).ceil.clamp(4, MOST)
          start = lowest_along
          (0...count).map { |i| stake((start + outline.length * i / count) % outline.length, nil) }.tap { name_roles(_1) }
        else along_the_line.tap { name_roles(_1) }
        end
      end

      # Both ends, every sharp corner, and between them stakes evenly apart.
      def along_the_line
        marks = [ 0.0, *outline.corners, outline.length ].each_with_object([]) do |mark, kept|
          kept << mark if kept.empty? || mark - kept.last > 1
        end
        marks[-1] = outline.length
        between = marks.each_cons(2).flat_map do |from, to|
          pieces = [ ((to - from) / spacing - 0.05).ceil, 1 ].max
          (0...pieces).map { |i| from + (to - from) * i / pieces }
        end
        corners = outline.corners.to_set
        [ *between, outline.length ].map { |along| stake(along, corners.include?(along) ? "corner" : nil) }
      end

      def stake(along, role) = Stake.new(position: outline.at(along).map { _1.round(8) }, along:, role:)

      def name_roles(stakes)
        return if stakes.empty?
        stakes.first.role = shape == "line" ? "start" : "lowest"
        stakes.last.role = "end" if shape == "line"
      end

      # A tree or a plant each, in the order one meets them along the row.
      def one_each
        names = MapFeature.labels_for(features)
        spots = features.map { |f| [ f, [ f.geometry.x.round(8), f.geometry.y.round(8) ] ] }
        origin = spots.first.last
        far = spots.max_by { |_, at| Geodesy.distance(origin, at) }.last
        start = spots.max_by { |_, at| Geodesy.distance(far, at) }.last
        along = 0.0
        before = nil
        spots.sort_by { |_, at| Geodesy.distance(start, at) }.map do |f, at|
          along += Geodesy.distance(before, at) if before
          before = at
          Stake.new(position: at, along:, role: "plant", feature_id: f.id, label: names[f.id])
        end
      end

      # In the order they were drawn; a straight-sided pond from its lowest one.
      def corner_marks
        marks = outline.chainage[0..-2]
        return marks unless feature.layer == "water" && heights
        marks.rotate(marks.each_index.min_by { |i| heights.between(*outline.at(marks[i])) || Float::INFINITY })
      end

      # Where the rim is lowest, water leaves first: stake 1 of a pond.
      def lowest_along
        steps = (0...48).map { |i| outline.length * i / 48 }
        steps.min_by { |along| heights&.between(*outline.at(along)) || Float::INFINITY } || 0
      end

      def positions = stakes.map(&:position)

      def known_levels = @known_levels ||= levels.compact

      def rows
        @rows ||= stakes.each_with_index.map do |stake, i|
          previous = stakes[i - 1].position if i.positive?
          level = levels[i] - levels[0] if levels[i] && levels[0]
          {
            n: i + 1, lng: stake.position[0], lat: stake.position[1], role: stake.role, featureId: stake.feature_id, label: stake.label,
            altitude: levels[i]&.round(2), level: level&.round(2), along: from_first(stake).round(2), ground: ground_along[i].round(2),
            fromPrevious: previous && Geodesy.distance(previous, stake.position).round(2),
            a: tape(i, fixed[0]), b: tape(i, fixed[1]), crossing: crossing(stake)
          }.compact
        end
      end

      # Tape from a stake to a fixed point, held level, and pulled tight when that differs.
      def tape(i, point)
        return nil unless point

        flat = Geodesy.distance(stakes[i].position, point.position)
        height = heights&.between(*point.position)
        taut = Math.hypot(flat, height - levels[i]) if height && levels[i]
        { m: flat.round(2), taut: (taut.round(2) if taut && taut - flat >= TAUT_M),
          far: (true if flat > FixedPoints::LONGEST_TAPE_M), hidden: (true if finder.hidden?(stakes[i].position, point)) }.compact
      end

      def finder = @finder ||= FixedPoints.new(map)

      # { deg:, weak: }: where two tapes meet too flat, the stake before checks it.
      def crossing(stake)
        return nil unless fixed.compact.size == 2
        deg = FixedPoints.crossing(stake.position, fixed[0].position, fixed[1].position)
        { deg: deg.round, weak: (true if deg < FixedPoints::WEAK_DEG) }.compact
      end

      def fixed_json
        a, b = fixed
        between = Geodesy.distance(a.position, b.position) if a && b
        rise = heights && between && [ a, b ].map { heights.between(*_1.position) }
        taut = Math.hypot(between, rise[1] - rise[0]) if rise&.all?
        { a: a&.as_json, b: b&.as_json, between: between&.round(2), betweenTaut: (taut.round(2) if taut && taut - between >= TAUT_M) }.compact
      end

      # Metres walked on the ground, slopes included, from stake 1 to each stake.
      def ground_along
        @ground_along ||= begin
          return stakes.map(&:along) if heights.nil?
          sum = 0.0
          stakes.each_with_index.map do |stake, i|
            sum += walked(stakes[i - 1], stake) if i.positive?
            sum
          end
        end
      end

      def walked(from, to)
        return Math.hypot(to.along - from.along, climb(from.position, to.position)) if shape == "points"
        way = (to.along - from.along) % outline.length
        steps = [ way.ceil, 1 ].max
        spots = (0..steps).map { |k| outline.at((from.along + way * k / steps).then { |s| outline.closed ? s % outline.length : s }) }
        spots.each_cons(2).sum { |p, q| Math.hypot(way / steps, climb(p, q)) }
      end

      def climb(a, b)
        from, to = heights.between(*a), heights.between(*b)
        from && to ? to - from : 0
      end

      # A pond's stakes start at its lowest rim, not where its outline was begun.
      def from_first(stake) = outline_closed? ? (stake.along - stakes.first.along) % outline.length : stake.along

      def outline_closed? = shape != "points" && outline.closed

      # The whole line; round a pond, back to stake 1.
      def total(measure)
        return nil if stakes.size < 2
        return (outline_closed? ? outline.length : rows.last[:along]).round(2) if measure == :along
        (ground_along.last + (outline_closed? && heights ? walked(stakes.last, stakes.first) : 0)).round(2)
      end

      # The two diagonals of a four-cornered work: equal, its corners are square.
      def diagonals
        return nil unless shape == "corners" && stakes.size == 4
        [ [ 0, 2 ], [ 1, 3 ] ].map { |i, j| { from: i + 1, to: j + 1, m: Geodesy.distance(positions[i], positions[j]).round(2) } }
      end

      def signed(value)
        cm = (value * 100).round
        cm.zero? ? "0 cm" : "#{cm.positive? ? '+' : '−'}#{cm.abs} cm"
      end
  end
end

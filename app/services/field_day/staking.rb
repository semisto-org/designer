module FieldDay
  # A work set out on the land: numbered stakes along a swale, a ditch, a
  # path or a hedge, around a pond, at the corners of a shelter, or one per
  # tree of a row (Marks); for each one two lengths of tape (Tapes, from two
  # fixed things, FixedPoints), its level against the first stake and how far
  # along the line it is.
  #
  # The line is the one the map draws and records, its bends rounded when it
  # says so (Outline). Distances are those of PostGIS on ::geography, on the
  # flat: a tape held level. Pulled tight down the slope it reads a little
  # more (`taut`), and that is what one reads outside; `ground` follows the
  # ground. On a trunk whose girth is known, a tape starts at its bark.
  #
  # One page holds 24 stakes. A longer line, or more plants, goes on several
  # pages (`part`): the numbers go on, each page has its own two fixed points.
  #
  # Levels come from the relief, which is only so sure (Relief::Tolerance):
  # the page says it, and what to check with an A-frame or a hose.
  #
  #   FieldDay::Staking.new(map, features: [ swale ]).as_json
  class Staking
    SPACINGS = [ 2, 3, 5, 10 ].freeze
    # On one page, and for one work.
    MOST = 24
    MOST_IN_ALL = 240
    LAYERS = %w[water access structures plants animals drawings].freeze
    # An outline with no more corners than this is set out by its corners.
    MOST_CORNERS = 8
    # A saved stake farther than this from the line stood on another line.
    STRAYED_M = 0.1
    # Under this, a tape pulled down the slope reads the same as one held level (m).
    TAUT_M = 0.03
    KEY = "staking".freeze

    attr_reader :map, :features

    # Can this element be staked out? Not what already stands, not a note,
    # and never a pipe or a cable: those plans stay in the app.
    def self.applies_to?(feature)
      LAYERS.include?(feature.layer) && feature.status == "active" && feature.geometry.present?
    end

    # The same from the ids of a request: elements of this map only.
    def self.for(map, ids:, **)
      ids = Array(ids).flat_map { _1.to_s.split(",") }.flat_map { ids_of(_1) }.uniq.first(MOST_IN_ALL)
      found = map.features.active.where(id: ids).index_by(&:id).values_at(*ids).compact
      raise Error, I18n.t("field_day.errors.not_found") if found.empty?
      new(map, features: found, **)
    end

    # « 1201-1224 »: the code printed on the page holds the many plants of a row.
    def self.ids_of(text)
      from, to = text.split("-").map(&:to_i)
      to ? (from..to).first(MOST_IN_ALL) : [ from.to_i ]
    end
    private_class_method :ids_of

    # `fixed`: keys of FixedPoints chosen by the person, nil for ours; `part`:
    # which page of a long line, from 1.
    def initialize(map, features:, fixed: nil, spacing: nil, part: nil)
      @map = map
      @features = features
      @asked_fixed = Array(fixed).compact_blank.map(&:to_s)
      @asked_spacing = spacing.presence&.to_i
      @asked_part = part.presence&.to_i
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
        own = [ @asked_spacing, saved&.fetch("spacing", nil) ].find { spacings.include?(_1) }
        # Left to us, as few pages as can be.
        least = shape == "line" && length > MOST ? 5 : 3
        own || spacings.find { |step| step >= least && length / step <= MOST - 1 } || spacings.last
      end
    end

    # The steps one can choose: a line that would take hundreds of stakes has fewer.
    def spacings
      @spacings ||= SPACINGS.select { length / _1 <= MOST_IN_ALL }.presence || [ (length / MOST_IN_ALL).ceil ]
    end

    # Every stake of the work, and those of this page.
    def whole = @whole ||= kept || marks.all
    def stakes = @stakes ||= whole[parts[part - 1]]

    # The ranks each page holds. Along a line, a page begins with the last stake of the one before: it stands already.
    def parts
      @parts ||= begin
        count = whole.size
        plants = shape == "points"
        pages = (plants ? count / MOST.to_f : (count - 1) / (MOST - 1.0)).ceil
        cuts = (0..pages).map { ((plants ? count : count - 1) * _1 / pages.to_f).round }
        count <= MOST ? [ 0..(count - 1) ] : cuts.each_cons(2).map { |from, to| plants ? from..(to - 1) : from..to }
      end
    end

    def part = (@asked_part || 1).clamp(1, parts.size)
    def parts? = parts.size > 1
    def numbers = (parts[part - 1].begin + 1)..(parts[part - 1].end + 1)

    # The stakes of the page already taken outside still stand on the line.
    def kept? = whole && @kept == true

    # Taken outside, then the line was moved: the paper no longer says true.
    def changed? = whole && @changed == true

    def fixed
      @fixed ||= begin
        wanted = @asked_fixed.presence || (Array(taken["fixed"]) if kept?)
        chosen = Array(wanted).filter_map { finder.find(_1) }.first(2)
        chosen.size == 2 && chosen[0] != chosen[1] ? chosen : finder.choose(positions)
      end
    end

    def tapes = @tapes ||= Tapes.new(positions, fixed:, finder:, numbers:, closed: shape != "points" && outline.closed && !parts?)

    def others
      @others ||= finder.near(positions).first(40)
    end

    def networks = @networks ||= Networks.new(self)

    def tolerance = @tolerance ||= Relief::Tolerance.for(map)

    # The ground read between the nodes of the relief, nil without one.
    def heights
      return @heights if defined?(@heights)
      terrain = map.terrain
      @heights = terrain&.ready? && terrain.grid.attached? ? Relief::Heights.new(terrain) : nil
    end

    # From A to B, as a tape reads it: « 50,95 m (tendu 51,20 m) ».
    def between = fixed_json[:between] && both(fixed_json[:between], fixed_json[:betweenTaut])

    def label
      return @label ||= FieldDay.names(features)[feature.id] if features.one?
      I18n.t("field_day.staking.several", count: features.size, name: MapFeature.labels_for([ feature ])[feature.id])
    end

    # The line has to be level: a swale, a keyline, a contour hedge bank.
    def level_line? = shape == "line" && %w[swale keyline fascine hedge_bank half_moon].include?(feature.kind)

    # Highest minus lowest stake (m), nil without a relief.
    def drop = known_levels.size > 1 ? (known_levels.max - known_levels.min).round(2) : nil

    # The number of the stake that stands lowest, nil without a relief.
    def lowest = levels.each_index.select { levels[_1] }.min_by { levels[_1] }&.then { numbers.first + _1 }

    # First to last along a line: how far the water, or the walker, goes down.
    def fall = levels.first && levels.last && shape == "line" ? (levels.last - levels.first).round(2) : nil

    # The height of each stake of the page, nil where the relief knows nothing.
    def levels = @levels ||= positions.map { height(_1) }

    def as_json(*)
      {
        features: features.map { |f| { id: f.id, kind: f.kind, layer: f.layer, planned: f.planned?, lockVersion: f.lock_version } },
        label:, shape:, spacing:, spacings: (spacings unless %w[points corners].include?(shape)), rounded: shape != "points" && outline.rounded?,
        stakes: rows, part: part_json, fixed: fixed_json, reach: tapes.as_json, candidates: others.map(&:as_json),
        length: length_of(whole)&.round(2), ground: ground_of(whole)&.round(2), drop:, fall:, levelLine: level_line?,
        diagonals:, tolerance: tolerance&.as_json,
        kept: kept?, changed: changed?, takenOn: taken["on"], seen: (saved&.fetch("seen", nil) if kept?)
      }.compact
    end

    # What « Je l'emporte » keeps on the element, so that the stakes of the
    # paper keep their numbers and their two fixed points until one is back.
    # Ids and the work's own stakes only: a public view learns nothing more.
    # What was measured outside stays.
    def to_property(on: Date.current)
      page = { "on" => on.iso8601, "fixed" => fixed.compact.map(&:key) }
      {
        "spacing" => spacing, "stakes" => whole.map { |s| s.position.map { _1.round(8) } }, "seen" => (saved["seen"] if kept?),
        **(parts? ? { "parts" => (kept? ? saved["parts"].to_h : {}).merge(part.to_s => page) } : page)
      }.compact
    end

    # The table as the notes of a task, one stake per line.
    def to_text
      a, b = fixed
      lines = [ I18n.t("field_day.text.intro", count: whole.size, spacing:) ]
      lines << I18n.t("field_day.networks.known") if networks.known?
      lines << I18n.t("field_day.text.part", from: numbers.first, to: numbers.last, part:, of: parts.size) if parts?
      lines << I18n.t("field_day.text.fixed", a: a.label, b: b.label, metres: between) if a && b
      lines << I18n.t("field_day.text.out", list: tapes.as_json[:out].join(", ")) if tapes.as_json.to_h[:out].present?
      lines << I18n.t("field_day.text.order", list: tapes.as_json[:order].join(", ")) if tapes.as_json.to_h.values_at(:relayed, :sighted).any?(&:present?)
      rows.each do |row|
        parts = [ row[:label], *[ [ "A", row[:a] ], [ "B", row[:b] ] ].filter_map { |mark, tape| tape && "#{tape[:from] ? I18n.t('field_day.fixed.stake', n: tape[:from]) : mark} #{both(tape[:m], tape[:taut])}" },
                  row[:sight] && I18n.t("field_day.text.sight", from: row[:sight][0], to: row[:sight][1]),
                  row[:level] && I18n.t("field_day.text.level", level: signed(row[:level])) ].compact
        lines << "#{row[:n]}. #{parts.join(' · ')}"
      end
      lines << I18n.t("field_day.text.tight") if rows.any? { |row| row.values_at(:a, :b).compact.any? { _1[:taut] } }
      lines << I18n.t("field_day.text.tolerance", cm: tolerance.centimetres) if tolerance
      lines.join("\n").truncate(Task::NOTES_MAX_LENGTH)
    end

    def metres(value) = "#{ActiveSupport::NumberHelper.number_to_rounded(value, precision: 2, separator: ',', delimiter: ' ')} m"

    # « 83,24 m (tendu 84,02 m) »: held level, and pulled tight when that differs.
    def both(flat, taut) = taut ? I18n.t("field_day.text.both", flat: metres(flat), taut: metres(taut)) : metres(flat)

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

      # When this page was taken outside, and with which two fixed points.
      def taken = (saved&.key?("parts") ? saved["parts"].to_h[part.to_s] : saved).to_h

      def length = shape == "points" ? 0 : outline.length

      def marks = @marks ||= Marks.new(features, shape:, outline: (outline unless shape == "points"), spacing:, heights:)

      # Another spacing asks for new stakes; the same line keeps its own.
      def kept
        return nil if saved.nil? || shape == "points" || (@asked_spacing && @asked_spacing != saved["spacing"])

        feet = saved["stakes"].map { |at| outline.foot(at) if at.is_a?(Array) && at.size == 2 && at.all?(Numeric) }
        whole = feet.size >= 2 && feet.all? && feet.all? { _1[0] <= STRAYED_M } && reaches_the_ends?(feet)
        @changed = !whole
        return nil unless whole

        @kept = true
        marks.again(saved["stakes"], feet.map(&:last))
      end

      def reaches_the_ends?(feet)
        outline.closed || (feet.first[1] <= STRAYED_M * 2 && outline.length - feet.last[1] <= STRAYED_M * 2)
      end

      def positions = stakes.map(&:position)

      def known_levels = @known_levels ||= levels.compact

      def rows
        @rows ||= stakes.each_with_index.map do |stake, i|
          previous = stakes[i - 1].position if i.positive?
          level = levels[i] - levels[0] if levels[i] && levels[0]
          apart = tape_between(positions[i], previous) if previous
          one, two = tapes.from(i)
          {
            n: numbers.first + i, lng: stake.position[0], lat: stake.position[1], role: stake.role, featureId: stake.feature_id, label: stake.label,
            altitude: levels[i]&.round(2), level: level&.round(2), along: along_of(stakes)[i].round(2), ground: ground_along[i].round(2),
            fromPrevious: apart&.fetch(:m), fromPreviousTaut: apart&.dig(:taut),
            a: tape(i, one), b: tape(i, two), sight: tapes.sight(i), crossing: crossing(stake, one, two)
          }.compact
        end
      end

      # Tape from a stake to a point, held level, and pulled tight when that differs.
      def tape(i, point)
        return nil unless point

        view = finder.view(positions[i], point)
        { **tape_between(positions[i], point.position, radius: point.radius), from: point.stake,
          far: (true if view[:metres] > FixedPoints::LONGEST_TAPE_M), hidden: (true if view[:hidden]) }.compact
      end

      # { m:, taut: }: from bark to bark when a trunk's girth is known.
      def tape_between(one, other, radius: nil)
        flat = [ Geodesy.distance(one, other) - radius.to_f, 0 ].max
        heights_there = heights && [ one, other ].map { height(_1) }
        taut = Math.hypot(flat, heights_there[1] - heights_there[0]) if heights_there&.all?
        { m: flat.round(2), taut: (taut.round(2) if taut && taut - flat >= TAUT_M) }.compact
      end

      def height(position) = (@height ||= {}).fetch(position) { @height[position] = heights&.between(*position) }

      def finder = @finder ||= FixedPoints.new(map, heights:)

      # { deg:, weak: }: where two tapes meet too flat, the stake before checks it.
      def crossing(stake, one, two)
        return nil unless one && two
        deg = FixedPoints.crossing(stake.position, one.position, two.position)
        { deg: deg.round, weak: (true if deg < FixedPoints::WEAK_DEG) }.compact
      end

      def fixed_json
        @fixed_json ||= begin
          a, b = fixed
          between = tape_between(a.position, b.position, radius: a.radius.to_f + b.radius.to_f) if a && b
          { a: a&.as_json, b: b&.as_json, between: between&.fetch(:m), betweenTaut: between&.dig(:taut) }.compact
        end
      end

      # Which page this is, and where every stake of the work stands: the line one changes is the whole one.
      def part_json
        return nil unless parts?
        { n: part, of: parts.size, from: numbers.first, to: numbers.last, total: whole.size, length: length_of(stakes).round(2), ground: ground_along.last.round(2), whole: whole.map(&:position) }
      end

      # Metres walked on the ground, slopes included, from the first stake of the page to each.
      def ground_along = @ground_along ||= walk(stakes)

      def walk(stakes)
        return along_of(stakes) if heights.nil?
        sum = 0.0
        stakes.each_with_index.map { |stake, i| i.zero? ? sum : sum += walked(stakes[i - 1], stake) }
      end

      def walked(from, to)
        return Math.hypot(to.along - from.along, climb(from.position, to.position)) if shape == "points"
        way = (to.along - from.along) % outline.length
        way = outline.length if way.zero? && from != to
        steps = [ way.ceil, 1 ].max
        spots = (0..steps).map { |k| outline.at((from.along + way * k / steps).then { |s| outline.closed ? s % outline.length : s }) }
        spots.each_cons(2).sum { |p, q| Math.hypot(way / steps, climb(p, q)) }
      end

      def climb(a, b)
        from, to = height(a), height(b)
        from && to ? to - from : 0
      end

      # From the first of these stakes: a pond's start at its lowest rim, not where its outline was begun.
      def along_of(stakes) = stakes.map { |stake| closed_line? ? (stake.along - stakes.first.along) % outline.length : stake.along - stakes.first.along }

      def closed_line? = shape != "points" && outline.closed

      # The whole of these stakes; round a pond, back to stake 1.
      def length_of(stakes)
        return nil if stakes.size < 2
        closed_line? && stakes.size == whole.size ? outline.length : along_of(stakes).last
      end

      def ground_of(stakes)
        return nil if stakes.size < 2
        walk(stakes).last + (closed_line? && heights ? walked(stakes.last, stakes.first) : 0)
      end

      # The two diagonals of a four-cornered work: equal, its corners are square.
      def diagonals
        return nil unless shape == "corners" && stakes.size == 4
        [ [ 0, 2 ], [ 1, 3 ] ].map { |i, j| { from: i + 1, to: j + 1, **tape_between(positions[i], positions[j]) } }
      end

      def signed(value)
        cm = (value * 100).round
        cm.zero? ? "0 cm" : "#{cm.positive? ? '+' : '−'}#{cm.abs} cm"
      end
  end
end

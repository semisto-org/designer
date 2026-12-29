module FieldDay
  # From where each stake is measured. Two tapes: from the two fixed points
  # when a tape of 50 m reaches it from both and they cross well enough;
  # otherwise from stakes that already stand, as one would do outside, each
  # new one from the two that place it best. On a straight stretch, where
  # every stake stands in one line, one sights along two of them and measures
  # from the last. What none of this places is said to be out of reach.
  #
  #   tapes = Tapes.new(positions, fixed: [ a, b ], finder:, numbers: 1..9)
  #   tapes.from(4)   # [ Point, Point ], where the two tapes are hooked
  #   tapes.order     # ranks, in the order the stakes can be driven in
  class Tapes
    # This far beside the line of two stakes, one is still in line with them (m).
    IN_LINE_M = 0.05
    # Close by, two short tapes may cross at a flat angle and still place a
    # stake well enough: down to this angle, and never adding more than this (m).
    FLAT_DEG = 6
    MOST_OFF_M = 0.5

    attr_reader :order

    def initialize(positions, fixed:, finder:, numbers:, closed: false)
      @positions = positions
      @a, @b = fixed
      @finder = finder
      @numbers = numbers.to_a
      @closed = closed
      @from = {}
      @sight = {}
      @off = {}
      @order = []
      drive_in if @a && @b
      @order = walk
    end

    # The two points a stake is measured from; one or none when nothing better stands there.
    def from(i) = @from[i] || [ @a, @b ]

    # The two stakes one sights along to drive this one in, nil when two tapes place it.
    def sight(i) = @sight[i]

    def direct?(i) = @from[i] == [ @a, @b ]
    def relayed?(i) = @from.key?(i) && !direct?(i) && !@sight.key?(i)

    # { direct:, relayed:, sighted:, out:, order: } in stake numbers, nil without two fixed points.
    def as_json(*)
      return nil unless @a && @b
      ranks = @positions.each_index
      { most: FixedPoints::LONGEST_TAPE_M, direct: numbers(ranks.select { direct?(_1) }), relayed: numbers(ranks.select { relayed?(_1) }),
        sighted: numbers(ranks.select { @sight.key?(_1) }), out: numbers(ranks.reject { @from.key?(_1) }), order: numbers(@order) }
    end

    private
      def numbers(ranks) = ranks.map { @numbers[_1] }

      def drive_in
        @positions.each_index { |i| put(i, [ @a, @b ]) if (@off[i] = off(i, @a, @b, FixedPoints::WEAK_DEG)) }
        # None from a good angle: the best of the others begins, its angle said to be weak.
        if @from.empty?
          i, value = @positions.each_index.filter_map { |k| (o = off(k, @a, @b, FixedPoints::LEAST_DEG)) && [ k, o ] }.min_by(&:last)
          return unless i
          @off[i] = value
          put(i, [ @a, @b ])
        end
        loop do
          follow(FixedPoints::WEAK_DEG)
          follow(FLAT_DEG, MOST_OFF_M)
          break unless line_up
        end
      end

      # One stake more on a straight stretch, in line with the two before it. True when there was one.
      def line_up
        last = @positions.size - 1
        each_way = @positions.each_index.reject { @from.key?(_1) }.product([ -1, 1 ]).map { |i, way| [ i, i + way, i + 2 * way ] }
        i, near, far = each_way.find { |ranks| ranks.all? { _1.between?(0, last) } && ranks.drop(1).all? { |k| @from.key?(k) } && in_line?(*ranks) }
        return false unless i

        apart = Geodesy.distance(@positions[near], @positions[i])
        @sight[i] = [ far, near ].map { @numbers[_1] }
        @off[i] = Math.hypot(@finder.misread(apart), @off[near]) + IN_LINE_M / 2
        put(i, [ relay(near), nil ])
        true
      end

      # Straight on from `far` by `near`, and no longer than what one sights along.
      def in_line?(i, near, far)
        ahead = Geodesy.offset(@positions[near], @positions[i])
        way = Geodesy.offset(@positions[far], @positions[near])
        base = Math.hypot(*way)
        return false if base < 1 || Math.hypot(*ahead) > base * 1.6

        along, aside = ahead[0] * way[0] + ahead[1] * way[1], ahead[0] * way[1] - ahead[1] * way[0]
        along.positive? && (aside / base).abs <= IN_LINE_M
      end

      def put(i, pair)
        @from[i] = pair
        @order << i
      end

      # One after the other, each beside one that stands: the walk one makes along the line.
      def follow(least, most = Float::INFINITY)
        loop do
          waiting = @positions.each_index.reject { @from.key?(_1) }
          best = [ waiting.select { beside?(_1) }, waiting ].lazy.filter_map { |ranks| ranks.filter_map { |i| found(i, least, most) }.min_by(&:last) }.first
          break unless best
          i, pair, @off[best.first] = best
          put(i, pair)
        end
      end

      # The same stakes as one walks: each waits for those it is measured from,
      # and the next one is the nearest along the line, onwards rather than back.
      def walk
        needs = @from.to_h { |i, points| [ i, [ *points.compact.filter_map(&:stake), *@sight[i] ].map { |n| @numbers.index(n) } ] }
        left, done, way = needs.keys.sort, [], 1
        until left.empty?
          last = done.last
          i = left.select { |k| (needs[k] - done).empty? }.min_by { |k| last ? [ (k - last).abs, (k - last) * way < 0 ? 1 : 0 ] : [ k, 0 ] }
          way = i <=> last if last
          done << left.delete(i)
        end
        done
      end

      def beside?(i)
        last = @positions.size - 1
        [ i - 1, i + 1 ].any? { |k| @from.key?(@closed ? k % (last + 1) : k) }
      end

      # [ rank, the two best points to place it from, how far off it could be ].
      # A stays the first tape and B the second: a stake takes the place of the other.
      def found(i, least, most)
        origins = [ @a, @b, *@order.map { relay(_1) } ]
        origins.combination(2).filter_map { |p, q| (o = off(i, p, q, least, most)) && [ i, p == @b ? [ q, p ] : [ p, q ], o ] }.min_by(&:last)
      end

      def relay(i)
        @relays ||= {}
        @relays[i] ||= FixedPoints::Point.of_stake(@numbers[i], @positions[i])
      end

      # How far off the two tapes would set it (m), nil when one does not
      # reach, goes through a wall, or crosses the other too flat. A stake
      # one measures from brings what it is off itself.
      def off(i, p, q, least, most = Float::INFINITY)
        one, two = [ p, q ].map { @finder.view(@positions[i], _1) }
        return nil if [ one, two ].any? { _1[:hidden] || _1[:metres] > FixedPoints::LONGEST_TAPE_M || _1[:metres] < FixedPoints::SHORTEST_TAPE_M }

        angle = (one[:bearing] - two[:bearing]).abs % 180
        angle = [ angle, 180 - angle ].min
        return nil if angle < least || Math.hypot(*[ one, two ].map { @finder.misread(_1[:metres]) }) / Math.sin(angle * Geodesy::RAD) > most
        Math.hypot(*[ [ one, p ], [ two, q ] ].map { |view, point| @finder.misread(view[:metres]) + carried(point) }) / Math.sin(angle * Geodesy::RAD)
      end

      def carried(point) = point.stake ? @off[@numbers.index(point.stake)].to_f : 0
  end
end

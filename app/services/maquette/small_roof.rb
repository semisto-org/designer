module Maquette
  # Where to cut a small roof, straight from its heights: every line along its
  # walls is tried, each side takes the slope that suits it best, and the cut
  # is kept when both sides together explain clearly more than one slope does.
  # It finds the ridge of a terraced house, the step down to its kitchen and
  # the lean-to behind.
  class SmallRoof
    MIN_SIDE = 5
    # The survey's own noise on a roof (m²): explaining more is reading noise.
    NOISE = 0.02
    # What a cut must be worth, against one slope (Bayesian information
    # criterion, with a margin).
    WORTH = 10.0
    # How far a ridge may stand from the best cut to be taken instead.
    RIDGE_REACH = 1.0

    def initialize(xs, ys, zs, axis)
      @xs = xs
      @ys = ys
      @zs = zs
      @ways = [ axis, axis + (Math::PI / 2) ].map { |angle| [ Math.cos(angle), Math.sin(angle) ] }
    end

    def plane(cells)
      return if cells.empty?
      choose(sums(cells)).last
    end

    # [a, b, c] (a·x + b·y + c = 0), nil when one slope is enough.
    def line(cells)
      return if cells.size < 2 * MIN_SIDE

      alone = choose(sums(cells)).first
      best = nil
      @ways.each do |a, b|
        order = cells.sort_by { |i| (a * @xs[i]) + (b * @ys[i]) }
        places = order.map { |i| (a * @xs[i]) + (b * @ys[i]) }
        before = running(order)
        after = running(order.reverse)
        (MIN_SIDE..(order.size - MIN_SIDE)).each do |k|
          next if places[k] - places[k - 1] < 0.02

          one = choose(before[k])
          two = choose(after[order.size - k])
          cost = one.first + two.first + Math.log(cells.size)
          best = [ cost, [ a, b, -(places[k] + places[k - 1]) / 2 ], one.last, two.last ] if best.nil? || cost < best.first
        end
      end
      return if best.nil? || alone - best.first < WORTH

      ridge(best[1], best[2], best[3]) || best[1]
    end

    private
      def sums(cells) = cells.each_with_object(RoofPlanes::Sums.new) { |i, all| all.add(@xs[i], @ys[i], @zs[i]) }

      # The sums of the first k cells, for every k.
      def running(order)
        all = RoofPlanes::Sums.new
        [ nil ] + order.map { |i| all.add(@xs[i], @ys[i], @zs[i]).dup }
      end

      # The cheapest of a level surface and a slope along either way.
      def choose(all)
        n = all.n
        level = (n * Math.log((all.level_error / n) + NOISE)) + Math.log(n)
        best = [ level, nil ]
        @ways.each do |way|
          cost = (n * Math.log((all.error_along(*way) / n) + NOISE)) + (2 * Math.log(n))
          best = [ cost, way ] if cost < best.first
        end
        plane = best.last ? all.plane_along(*best.last) : all.level
        # A slope no roof has: a tree over the edge, a tower.
        plane = all.level if plane.slope > 2.2
        [ best.first, plane ]
      end

      # Where the two slopes meet, when it is by the cut.
      def ridge(cut, one, two)
        a = one.a - two.a
        b = one.b - two.b
        length = Math.hypot(a, b)
        return if length < 0.15

        line = [ a / length, b / length, (one.c - two.c) / length ]
        same_way = (line[0] * cut[0]) + (line[1] * cut[1])
        return if same_way.abs < 0.99

        line = line.map(&:-@) if same_way.negative?
        line if (line[2] - cut[2]).abs < RIDGE_REACH
      end
  end
end

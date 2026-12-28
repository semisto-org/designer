module Maquette
  # A building's roof as flat faces over its official footprint, from the
  # heights the LiDAR measured inside it.
  #
  # The slopes come from RoofPlanes. The footprint is then cut in two, again
  # and again, along the line that best separates two slopes: where they meet
  # (a ridge, a valley, a hip) or, when one stands higher, along a wall's
  # direction. Each piece ends with one slope; between two pieces at different
  # heights, a wall closes the step.
  #
  # A terraced house five metres wide shows too few cells for slopes to grow:
  # small roofs are also cut the direct way (SmallRoof), and the reading that
  # explains the heights best is kept.
  class Roof
    # `ring`: [[x, y, height], …], not closed. `walls`: for each side of the
    # ring, nil (nothing to close) or the heights the wall goes down to at
    # both ends (0 = the ground). `cells`: the places of the heights read there.
    Face = Struct.new(:ring, :walls, :cells)

    MAX_CELLS = 2_500
    MAX_DEPTH = 7
    MIN_SIDE = 4
    MIN_CELLS = 6
    SMALL = 400
    STEP = 0.2
    LOWEST = 1.8
    FAR = 10_000.0
    FACTORY = RGeo::Geos.factory(srid: 0)

    # `rings`: the footprint's outer ring then its courtyards, metres, closed.
    # Cells: positions, heights above the building's ground and grid places.
    def self.fit(rings, xs, ys, zs, cols, rows) = new(rings, xs, ys, zs, cols, rows).faces

    # A roof nobody measured: level, at a usual height.
    def self.level(rings, height)
      roof = new(rings, [], [], [], [], [])
      roof.send(:level_faces, height)
    end

    # The direction of the longest walls (radians, modulo a quarter turn).
    def self.axis(ring)
      quarter = Math::PI / 2
      x = y = 0.0
      ring.each_cons(2) do |(x1, y1), (x2, y2)|
        angle = Math.atan2(y2 - y1, x2 - x1) * 4
        length = Math.hypot(x2 - x1, y2 - y1)
        x += length * length * Math.cos(angle)
        y += length * length * Math.sin(angle)
      end
      (Math.atan2(y, x) / 4) % quarter
    end

    def initialize(rings, xs, ys, zs, cols, rows)
      @rings = rings
      @xs = xs
      @ys = ys
      @zs = zs
      @cols = cols
      @rows = rows
      @axis = self.class.axis(rings.first)
    end

    def faces
      return level_faces(typical_height) if @xs.size < MIN_CELLS

      readings = []
      found = RoofPlanes.new(@xs, @ys, @zs, @cols, @rows, axis: @axis).call
      if found.planes.any?
        @planes = found.planes
        @labels = found.labels
        readings << leaves { |polygon, cells| divide(polygon, cells, 0) }
      end
      if @xs.size <= SMALL
        small = SmallRoof.new(@xs, @ys, @zs, @axis)
        readings << leaves { |polygon, cells| divide_small(polygon, cells, small, 0) }
      end
      return level_faces(typical_height) if readings.empty?

      @leaves = readings.min_by { |pieces| misfit(pieces) }
      build
    end

    private
      # A warehouse does not need its ten thousand cells to be cut right.
      def sample
        all = @xs.size
        return (0...all).to_a if all <= MAX_CELLS

        (0...all).step(all.fdiv(MAX_CELLS).ceil).to_a
      end

      def footprint
        outer, *holes = @rings.map { |ring| FACTORY.linear_ring(ring.map { |x, y| FACTORY.point(x, y) }) }
        polygon = FACTORY.polygon(outer, holes)
        # A few official outlines cross themselves.
        polygons(polygon.valid? ? polygon : polygon.make_valid)
      end

      def polygons(geometry)
        parts = geometry.respond_to?(:each) && !geometry.is_a?(RGeo::Feature::Polygon) ? geometry.to_a : [ geometry ]
        parts.select { |part| part.geometry_type == RGeo::Feature::Polygon && part.area > 0.3 }
      end

      def typical_height
        return 3.0 if @zs.empty?
        [ @zs.sort[@zs.size / 2], LOWEST ].max
      end

      def level_faces(height)
        level = RoofPlanes::Plane.new(0.0, 0.0, height)
        @leaves = leaves { |polygon, cells| through_courtyards(polygon, cells) { |part, inside| @leaves << [ outline(part), level, inside ] } }
        build
      end

      def leaves
        @leaves = []
        footprint.each { |polygon| yield polygon, cells_in(polygon, sample) }
        @leaves
      end

      def outline(polygon) = polygon.exterior_ring.points[0...-1].map { |p| [ p.x, p.y ] }

      # How badly faces explain the heights: distances capped at a metre (a
      # chimney is not a slope), and a price for each more face.
      def misfit(pieces)
        gaps = pieces.sum { |_, plane, cells| cells.sum { |i| [ (@zs[i] - plane.at(@xs[i], @ys[i])).abs, 1.0 ].min } }
        gaps + (pieces.size * 0.8)
      end

      # A face has no hole: a courtyard is first cut through.
      def through_courtyards(polygon, cells, &block)
        hole = polygon.interior_rings.first
        return block.call(polygon, cells) unless hole

        a = Math.cos(@axis)
        b = Math.sin(@axis)
        middle = hole.points.sum { |p| (p.x * a) + (p.y * b) } / hole.points.size
        halves(polygon, cells, [ a, b, -middle ]).each { |part, inside| through_courtyards(part, inside, &block) }
      end

      def divide(polygon, cells, depth)
        return through_courtyards(polygon, cells) { |part, inside| divide(part, inside, depth + 1) } if polygon.interior_rings.any?

        counts = cells.filter_map { |i| @labels[i] }.tally
        line = best_line(cells, counts) if depth < MAX_DEPTH && polygon.area > 5 && counts.size > 1
        if line && (parts = whole(polygon, cells, line))
          return parts.each { |part, inside| divide(part, inside, depth + 1) }
        end
        @leaves << [ outline(polygon), @planes[counts.max_by(&:last)&.first || @planes.index(&:itself)], cells ]
      end

      def divide_small(polygon, cells, small, depth)
        return through_courtyards(polygon, cells) { |part, inside| divide_small(part, inside, small, depth + 1) } if polygon.interior_rings.any?

        line = small.line(cells) if depth < 4
        if line && (parts = whole(polygon, cells, line))
          return parts.each { |part, inside| divide_small(part, inside, small, depth + 1) }
        end
        @leaves << [ outline(polygon), small.plane(cells) || RoofPlanes::Plane.new(0.0, 0.0, typical_height), cells ]
      end

      # The two sides of a cut, nil when it would lose ground (a footprint
      # that crosses itself).
      def whole(polygon, cells, line)
        parts = halves(polygon, cells, line)
        parts if parts.size > 1 && (parts.sum { |part, _| part.area } - polygon.area).abs <= [ polygon.area * 0.02, 0.7 ].max
      end

      # Lines are [a, b, c]: a·x + b·y + c = 0, (a, b) of length 1.
      def halves(polygon, cells, line)
        a, b, c = line
        px = -a * c
        py = -b * c
        [ 1, -1 ].flat_map do |side|
          corners = [ [ -b * FAR, a * FAR ], [ b * FAR, -a * FAR ], [ (b * FAR) + (a * FAR * side), (-a * FAR) + (b * FAR * side) ],
                      [ (-b * FAR) + (a * FAR * side), (a * FAR) + (b * FAR * side) ] ]
          half = FACTORY.polygon(FACTORY.linear_ring((corners + [ corners.first ]).map { |x, y| FACTORY.point(px + x, py + y) }))
          parts = polygons(polygon.intersection(half))
          own = cells.select { |i| (((a * @xs[i]) + (b * @ys[i]) + c) * side) >= 0 }
          parts.map { |part| [ part, parts.one? ? own : cells_in(part, own) ] }
        end
      rescue RGeo::Error::RGeoError
        []
      end

      def best_line(cells, counts)
        total = counts.values.sum
        wrong = total - counts.values.max
        need = [ 5, total * 0.035 ].max
        return if wrong < need

        known = cells.select { |i| @labels[i] }
        stump, stump_gain = best_step(known, total, wrong)
        meeting, meeting_gain = best_meeting(known, counts, wrong)
        line, gain = meeting_gain >= stump_gain * 0.8 ? [ meeting, meeting_gain ] : [ stump, stump_gain ]
        line if gain >= need
      end

      # Where two slopes meet in space.
      def best_meeting(cells, counts, wrong)
        best = [ nil, 0 ]
        counts.max_by(4, &:last).map(&:first).combination(2) do |j, k|
          a = @planes[j].a - @planes[k].a
          b = @planes[j].b - @planes[k].b
          length = Math.hypot(a, b)
          next if length < 0.1

          line = [ a / length, b / length, (@planes[j].c - @planes[k].c) / length ]
          one = Hash.new(0)
          two = Hash.new(0)
          cells.each { |i| ((line[0] * @xs[i]) + (line[1] * @ys[i]) + line[2] >= 0 ? one : two)[@labels[i]] += 1 }
          gain = gain_of(one, two, wrong)
          best = [ line, gain ] if gain > best.last
        end
        best
      end

      # Where one part stands above another: a line along the walls.
      def best_step(cells, total, wrong)
        best = [ nil, 0 ]
        [ @axis, @axis + (Math::PI / 2) ].each do |angle|
          a = Math.cos(angle)
          b = Math.sin(angle)
          order = cells.map { |i| [ (a * @xs[i]) + (b * @ys[i]), @labels[i] ] }.sort_by!(&:first)
          one = Hash.new(0)
          two = order.map(&:last).tally
          two.default = 0
          order.each_with_index do |(place, label), rank|
            one[label] += 1
            two[label] -= 1
            following = order[rank + 1]
            next if following.nil? || following.first - place < 0.05 || rank + 1 < MIN_SIDE || total - rank - 1 < MIN_SIDE

            gain = gain_of(one, two, wrong)
            best = [ [ a, b, -(place + following.first) / 2 ], gain ] if gain > best.last
          end
        end
        best
      end

      def gain_of(one, two, wrong)
        sizes = [ one, two ].map { |side| side.values.sum }
        return 0 if sizes.min < MIN_SIDE
        wrong - sizes.sum + (one.values.max || 0) + (two.values.max || 0)
      end

      def cells_in(polygon, cells)
        rings = [ polygon.exterior_ring, *polygon.interior_rings ].map { |ring| ring.points.map { |p| [ p.x, p.y ] } }
        cells.select { |i| rings.count { |ring| Rings.inside?(ring, @xs[i], @ys[i]) } == 1 }
      end

      def build
        @leaves = @leaves.map { |ring, plane, cells| [ ring, bounded(plane, cells), cells ] }
        with_corners = @leaves.each_with_index.map { |(ring, *), k| add_corners(ring, k) }
        @leaves.each_with_index.map do |(_, slope, cells), k|
          ring = with_corners[k].map { |x, y| [ x, y, slope.call(x, y) ] }
          walls = ring.each_index.map { |i| wall(ring[i], ring[(i + 1) % ring.size], k) }
          Face.new(ring, walls, cells)
        end
      end

      # A slope runs on to the eaves, without leaving what was measured.
      def bounded(plane, cells)
        heights = cells.map { |i| @zs[i] }.sort
        return ->(x, y) { [ plane.at(x, y), LOWEST ].max } if heights.empty?

        low = [ heights[heights.size / 20] - 1.5, LOWEST ].max
        high = [ heights[-1 - (heights.size / 20)] + 1.0, low ].max
        ->(x, y) { plane.at(x, y).clamp(low, high) }
      end

      # The corners of the other faces that lie on this one's sides.
      def add_corners(ring, own)
        others = @leaves.each_with_index.flat_map { |(points, *), k| k == own ? [] : points }
        return ring if others.empty?

        ring.each_index.flat_map do |i|
          from = ring[i]
          to = ring[(i + 1) % ring.size]
          dx = to[0] - from[0]
          dy = to[1] - from[1]
          length = Math.hypot(dx, dy)
          next [ from ] if length < 0.2

          on_side = others.filter_map do |x, y|
            t = (((x - from[0]) * dx) + ((y - from[1]) * dy)) / (length * length)
            next if t * length < 0.1 || (1 - t) * length < 0.1
            [ t, [ x, y ] ] if (((x - from[0]) * dy) - ((y - from[1]) * dx)).abs / length < 0.02
          end
          [ from, *on_side.sort_by(&:first).each_with_object([]) { |(t, p), kept| kept << [ t, p ] if kept.empty? || (t - kept.last[0]) * length > 0.1 }.map(&:last) ]
        end
      end

      # What closes the side from `from` to `to`: down to the ground outside,
      # down to the lower neighbour inside, nothing against a higher one.
      def wall(from, to, own)
        dx = to[0] - from[0]
        dy = to[1] - from[1]
        length = Math.hypot(dx, dy)
        return if length < 0.05

        x = (from[0] + to[0]) / 2
        y = (from[1] + to[1]) / 2
        nx = dy / length * 0.05
        ny = -dx / length * 0.05
        next_door = @leaves.each_with_index.find do |(ring, *), k|
          k != own && (Rings.inside?(ring, x + nx, y + ny) || Rings.inside?(ring, x - nx, y - ny))
        end
        return [ 0.0, 0.0 ] unless next_door

        slope = next_door.first[1]
        low = [ slope.call(from[0], from[1]), slope.call(to[0], to[1]) ]
        return if from[2] - low[0] < STEP && to[2] - low[1] < STEP

        [ [ low[0], from[2] ].min, [ low[1], to[2] ].min ]
      end
  end
end

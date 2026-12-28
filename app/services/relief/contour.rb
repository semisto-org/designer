module Relief
  # The contour line through a point of the map's terrain: the line where the
  # ground stays at the same height as that point. Swales, keylines and hedges
  # across the slope sit on it; a few tens of centimetres off and a swale
  # becomes a ditch that concentrates water.
  #
  # The heights are lightly smoothed (a mean over about 2 m, so the noise of a
  # 1 m LiDAR grid does not make the line zigzag). Some services answer a 1 m
  # grid with coarser steps (the IGN's altimetry API repeats each height over
  # about 3 × 5 m): the size of these plateaus is measured around the point,
  # and the mean widened to it, twice, or the line would climb stairs. The
  # line is then followed square by square from the point, both ways (marching
  # squares, saddles resolved by the square's centre), until it leaves the
  # grid, meets missing data or closes on itself.
  #
  # The line proposed is drawn taut, as one digs it: smoothed along its length
  # but never more than LEVEL_TOLERANCE_M off its level. `computed` is the line
  # as the relief gives it before that, to compare. Both are clipped to the
  # map's boundary, keeping the piece that passes through the point.
  class Contour
    class Error < StandardError
      attr_reader :key

      def initialize(key)
        @key = key
        super(I18n.t("relief.contour.errors.#{key}"))
      end
    end

    Result = Data.define(:geometry, :computed, :elevation_m, :length_m, :closed) do
      def as_json(*) = { geometry:, computed:, elevationM: elevation_m, lengthM: length_m, closed: }
    end

    SMOOTHING_M = 2.0
    MAX_STEPS = 400_000
    # Tolerance of the simplification, in cells.
    SIMPLIFY_CELLS = 0.3
    TAUT_SIMPLIFY_CELLS = 0.1
    # Half-side (cells) of the window where plateaus are measured, the mean
    # run of equal heights that counts as one, and the widest mean allowed.
    PLATEAU_WINDOW = 60
    PLATEAU_CELLS = 1.5
    MAX_RADIUS = 4
    COMPUTED_TRIES = 20
    # The taut line: a Gaussian mean along its length, kept at its level.
    TAUT_SIGMA_M = 4.0
    LEVEL_TOLERANCE_M = 0.05
    # Edges of a square: 0 top, 1 right, 2 bottom, 3 left. Leaving through an
    # edge enters the neighbour through the opposite one.
    MOVES = { 0 => [ 0, -1, 2 ], 1 => [ 1, 0, 3 ], 2 => [ 0, 1, 0 ], 3 => [ -1, 0, 1 ] }.freeze

    def initialize(map, lng:, lat:, heights: nil)
      @map = map
      @terrain = map.terrain
      @lng = lng.to_f
      @lat = lat.to_f
      @raw = heights
    end

    def call
      raise Error, :no_relief unless @terrain&.ready? && @terrain.grid.attached?
      raise Error, :outside_boundary if @map.boundary && !inside_boundary?

      load_grid
      fc, fr = to_grid(@lng, @lat)
      c0 = fc.floor
      r0 = fr.floor
      raise Error, :outside_relief unless square_inside?(c0, r0) && square_known?(c0, r0)

      geometry = trace(fc, fr, plateau_smoothing(c0, r0)) { |line, closed| simplify(taut(line, closed), closed, TAUT_SIMPLIFY_CELLS) }
      raise Error, :flat unless geometry

      elevation_m = @level.round(2)
      Result.new(geometry:, computed: computed_near(fc, fr, geometry), elevation_m:, length_m: length_m(geometry),
        closed: geometry["coordinates"].first == geometry["coordinates"].last)
    end

    private
      def inside_boundary?
        Map.where(id: @map.id).where("ST_Covers(boundary, ST_SetSRID(ST_MakePoint(?, ?), 4326))", @lng, @lat).exists?
      end

      def load_grid
        @cols = @terrain.cols
        @rows = @terrain.rows
        @raw ||= @terrain.grid.download.unpack("v*")
        @nodata = @terrain.nodata || Raster::NODATA
        @z_min = @terrain.z_min.to_f
        @z_unit = (@terrain.z_unit || Raster::Z_UNIT).to_f
        @cell = @terrain.cell_size_m.to_f
        use smoothing(base_radius, base_radius, 1)
      end

      Smoothing = Data.define(:cols, :rows, :passes)

      def smoothing(cols, rows, passes) = Smoothing.new(cols:, rows:, passes:)
      def base_radius = (SMOOTHING_M / 2 / @cell).round.clamp(1, 3)

      def use(smoothing)
        @smoothing = smoothing
        @smooth = Array.new(smoothing.passes) { {} }
      end

      # The line through the point on the heights smoothed so, as a GeoJSON
      # LineString; nil where the ground is flat.
      def trace(fc, fr, smoothing)
        c0 = fc.floor
        r0 = fr.floor
        return nil unless square_inside?(c0, r0) && square_known?(c0, r0)

        use smoothing
        @level = bilinear(c0, r0, fc - c0, fr - r0)
        line, closed = follow(c0, r0, fc, fr)
        line.size < 2 ? nil : clip(yield(line, closed))
      end

      # The line as the relief gives it. In the middle of a plateau there is
      # none: it is then read from the nearest place along the proposed line.
      def computed_near(fc, fr, geometry)
        along = geometry["coordinates"].map { |lng, lat| to_grid(lng, lat) }
        along = resample(along).sort_by { |c, r| Math.hypot(c - fc, r - fr) }.first(COMPUTED_TRIES)
        [ [ fc, fr ], *along ].each do |c, r|
          line = trace(c, r, smoothing(base_radius, base_radius, 1)) { |points, closed| simplify(points, closed, SIMPLIFY_CELLS) }
          return line if line
        end
        nil
      end

      # A mean as wide as the relief's plateaus: over exactly one plateau it
      # turns a flight of steps back into a slope.
      def plateau_smoothing(c0, r0)
        runs = [ mean_run(c0, r0, 1, 0), mean_run(c0, r0, 0, 1) ]
        return smoothing(base_radius, base_radius, 1) if runs.all? { |run| run < PLATEAU_CELLS }

        cols, rows = runs.map { |run| [ (run / 2).ceil, base_radius ].max.clamp(1, MAX_RADIUS) }
        smoothing(cols, rows, 2)
      end

      # Mean number of cells in a row (dc) or a column (dr) that share the same
      # height around the point, capped (a level row never changes).
      def mean_run(c0, r0, dc, dr)
        pairs = changes = 0
        ([ r0 - PLATEAU_WINDOW, 0 ].max..[ r0 + PLATEAU_WINDOW, @rows - 1 - dr ].min).each do |r|
          ([ c0 - PLATEAU_WINDOW, 0 ].max..[ c0 + PLATEAU_WINDOW, @cols - 1 - dc ].min).each do |c|
            a = @raw[r * @cols + c]
            b = @raw[(r + dr) * @cols + c + dc]
            next if a.nil? || b.nil? || a == @nodata || b == @nodata

            pairs += 1
            changes += 1 if a != b
          end
        end
        [ pairs / [ changes, 1 ].max.to_f, 2.0 * MAX_RADIUS ].min
      end

      def to_grid(lng, lat)
        x, y = Mercator.forward(lng, lat)
        [ (x - @terrain.west) / @terrain.step, (@terrain.north - y) / @terrain.step ]
      end

      def to_lnglat(c, r)
        lng, lat = Mercator.inverse(@terrain.west + c * @terrain.step, @terrain.north - r * @terrain.step)
        [ lng.round(8), lat.round(8) ]
      end

      # Mean of the known heights around a node; nil where the node itself is missing.
      def height(c, r, pass = @smoothing.passes)
        return raw_height(c, r) if pass.zero?

        cache = @smooth[pass - 1]
        index = r * @cols + c
        return cache[index] if cache.key?(index)

        cache[index] = raw_height(c, r) && begin
          sum = 0.0
          count = 0
          ([ r - @smoothing.rows, 0 ].max..[ r + @smoothing.rows, @rows - 1 ].min).each do |rr|
            ([ c - @smoothing.cols, 0 ].max..[ c + @smoothing.cols, @cols - 1 ].min).each do |cc|
              z = height(cc, rr, pass - 1) or next

              sum += z
              count += 1
            end
          end
          sum / count
        end
      end

      def raw_height(c, r)
        raw = @raw[r * @cols + c]
        raw.nil? || raw == @nodata ? nil : @z_min + raw * @z_unit
      end

      def square_inside?(c, r) = c >= 0 && r >= 0 && c < @cols - 1 && r < @rows - 1

      def corners(c, r) = [ height(c, r), height(c + 1, r), height(c + 1, r + 1), height(c, r + 1) ]

      def square_known?(c, r) = corners(c, r).none?(&:nil?)

      def bilinear(c, r, u, v)
        tl, tr, br, bl = corners(c, r)
        top = tl + (tr - tl) * u
        bottom = bl + (br - bl) * u
        top + (bottom - top) * v
      end

      # The node pairs of each edge, in the order of `corners`.
      EDGE_CORNERS = { 0 => [ 0, 1 ], 1 => [ 1, 2 ], 2 => [ 3, 2 ], 3 => [ 0, 3 ] }.freeze
      # Offsets of the corners from the square's north-west node.
      CORNER_OFFSETS = [ [ 0, 0 ], [ 1, 0 ], [ 1, 1 ], [ 0, 1 ] ].freeze

      def crossings(c, r)
        z = corners(c, r)
        above = z.map { |h| h >= @level }
        EDGE_CORNERS.select { |_, (a, b)| above[a] != above[b] }.keys
      end

      # Where the line crosses an edge, in grid coordinates.
      def crossing_point(c, r, edge)
        z = corners(c, r)
        a, b = EDGE_CORNERS[edge]
        t = (@level - z[a]) / (z[b] - z[a])
        ac, ar = CORNER_OFFSETS[a]
        bc, br = CORNER_OFFSETS[b]
        [ c + ac + (bc - ac) * t, r + ar + (br - ar) * t ]
      end

      # The edge the line leaves through, having entered through `entry`.
      def exit_edge(c, r, entry)
        edges = crossings(c, r)
        return nil unless edges.include?(entry)
        return (edges - [ entry ]).first if edges.size == 2

        # A saddle: the centre says which corners the high ground joins.
        z = corners(c, r)
        centre_above = z.sum / 4 >= @level
        pairs = centre_above == (z[0] >= @level) ? [ [ 0, 1 ], [ 2, 3 ] ] : [ [ 0, 3 ], [ 1, 2 ] ]
        (pairs.find { |p| p.include?(entry) } - [ entry ]).first
      end

      # The two edges of the starting square that carry the point's line.
      def start_edges(c0, r0, fc, fr)
        edges = crossings(c0, r0)
        return edges if edges.size == 2
        return nil unless edges.size == 4

        z = corners(c0, r0)
        centre_above = z.sum / 4 >= @level
        pairs = centre_above == (z[0] >= @level) ? [ [ 0, 1 ], [ 2, 3 ] ] : [ [ 0, 3 ], [ 1, 2 ] ]
        pairs.min_by do |pair|
          a, b = pair.map { |e| crossing_point(c0, r0, e) }
          segment_distance([ fc, fr ], a, b)
        end
      end

      # Grid points of the line, and whether it closes on itself.
      def follow(c0, r0, fc, fr)
        first, second = start_edges(c0, r0, fc, fr)
        return [ [], false ] unless first

        forward, closed = walk(c0, r0, second, stop: [ c0, r0 ])
        return [ [ crossing_point(c0, r0, first), crossing_point(c0, r0, second) ] + forward, true ] if closed

        backward, = walk(c0, r0, first, stop: [ c0, r0 ])
        [ backward.reverse + [ crossing_point(c0, r0, first), crossing_point(c0, r0, second) ] + forward, false ]
      end

      # From the square (c, r), leave through `edge` and keep going.
      def walk(c, r, edge, stop:)
        points = []
        MAX_STEPS.times do
          dc, dr, entry = MOVES[edge]
          c += dc
          r += dr
          return [ points, false ] unless square_inside?(c, r) && square_known?(c, r)
          return [ points, true ] if [ c, r ] == stop

          edge = exit_edge(c, r, entry)
          return [ points, false ] unless edge

          points << crossing_point(c, r, edge)
        end
        [ points, false ]
      end

      def segment_distance(p, a, b)
        dx = b[0] - a[0]
        dy = b[1] - a[1]
        len2 = dx * dx + dy * dy
        t = len2.zero? ? 0 : (((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2).clamp(0, 1)
        Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
      end

      # The line drawn taut: resampled every cell, averaged along its length,
      # and brought back towards the traced line wherever that would leave the
      # level by more than the tolerance (a sharp bend on a steep slope).
      def taut(points, closed)
        points += [ points.first ] if closed && points.first != points.last
        line = resample(points)
        return points if line.size < 5

        reach = (3 * TAUT_SIGMA_M / @cell).ceil
        weights = (0..reach).map { |k| Math.exp(-0.5 * (k * @cell / TAUT_SIGMA_M)**2) }
        last = line.size - 1
        # A closed line goes on past its ends (its last point is its first).
        at = closed ? ->(list, i) { list[i % last] } : ->(list, i) { list[i.clamp(0, last)] }
        smoothed = line.each_index.map do |i|
          k_max = closed ? reach : [ reach, i, last - i ].min
          c = r = total = 0.0
          (-k_max..k_max).each do |k|
            weight = weights[k.abs]
            point = at.call(line, i + k)
            c += point[0] * weight
            r += point[1] * weight
            total += weight
          end
          [ c / total, r / total ]
        end

        share = smoothed.map { |c, r| level_share(c, r) }
        spread = (TAUT_SIGMA_M / @cell).ceil
        # The strictest share nearby, then its mean: the line comes back without a kink.
        share = share.each_index.map { |i| (-spread..spread).map { |k| at.call(share, i + k) }.min }
        share = share.each_index.map { |i| (-spread..spread).sum { |k| at.call(share, i + k) } / (2 * spread + 1) }
        line.each_index.map do |i|
          [ 0, 1 ].map { |axis| line[i][axis] + (smoothed[i][axis] - line[i][axis]) * share[i] }
        end
      end

      # How much of the smoothing a point can take and stay at its level (0 to 1).
      def level_share(c, r)
        c0 = c.floor
        r0 = r.floor
        return 0.0 unless square_inside?(c0, r0) && square_known?(c0, r0)

        [ 1.0, LEVEL_TOLERANCE_M / [ (bilinear(c0, r0, c - c0, r - r0) - @level).abs, 1e-9 ].max ].min
      end

      # Points about one cell apart along the line, both ends kept.
      def resample(points)
        lengths = points.each_cons(2).map { |a, b| Math.hypot(b[0] - a[0], b[1] - a[1]) }
        total = lengths.sum
        count = total.floor
        return points if count < 1

        index = 0
        travelled = 0.0
        (0..count).map do |k|
          target = total * k / count
          while index < lengths.size - 1 && travelled + lengths[index] < target
            travelled += lengths[index]
            index += 1
          end
          t = lengths[index].zero? ? 0.0 : ((target - travelled) / lengths[index]).clamp(0.0, 1.0)
          a, b = points[index], points[index + 1]
          [ a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t ]
        end
      end

      # Douglas–Peucker on the grid points, then to longitude/latitude.
      def simplify(points, closed, tolerance)
        points = points.chunk_while { |a, b| a == b }.map(&:first)
        kept = douglas_peucker(points, tolerance)
        kept << kept.first if closed && kept.first != kept.last
        kept.map { |c, r| to_lnglat(c, r) }
      end

      def douglas_peucker(points, tolerance)
        return points if points.size < 3

        keep = Array.new(points.size, false)
        keep[0] = keep[-1] = true
        stack = [ [ 0, points.size - 1 ] ]
        until stack.empty?
          from, to = stack.pop
          next if to - from < 2

          index, distance = ((from + 1)...to).map { |i| [ i, segment_distance(points[i], points[from], points[to]) ] }.max_by(&:last)
          next unless distance > tolerance

          keep[index] = true
          stack << [ from, index ] << [ index, to ]
        end
        points.select.with_index { |_, i| keep[i] }
      end

      # The piece of the line inside the boundary that passes nearest the point.
      def clip(coordinates)
        line = { "type" => "LineString", "coordinates" => coordinates }
        return line unless @map.boundary

        json = Map.connection.select_value(<<~SQL.squish, "contour", [ line.to_json, @map.id, @lng, @lat ])
          SELECT ST_AsGeoJSON(piece, 8) FROM (
            SELECT (ST_Dump(ST_LineMerge(ST_Intersection(m.boundary, ST_SetSRID(ST_GeomFromGeoJSON($1), 4326))))).geom AS piece
            FROM maps m WHERE m.id = $2
          ) pieces
          WHERE ST_GeometryType(piece) = 'ST_LineString'
          ORDER BY ST_Distance(piece, ST_SetSRID(ST_MakePoint($3, $4), 4326))
          LIMIT 1
        SQL
        json && JSON.parse(json)
      end

      def length_m(geometry)
        Map.connection.select_value(
          "SELECT ST_Length(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)::geography)", "contour", [ geometry.to_json ]
        ).to_f.round(1)
      end
  end
end

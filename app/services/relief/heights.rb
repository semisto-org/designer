module Relief
  # The ground's height at a WGS84 position, read from a map's terrain grid:
  # the mean of the known nodes within about a metre (a 1 m LiDAR grid has
  # noise; a tank stand or a pipe end sits on a patch of ground, not a node).
  # nil outside the grid or where it has no data.
  class Heights
    RADIUS_M = 1.0
    # A relief published in steps (see Contour): the mean run of equal heights
    # that counts as a plateau, the widest mean allowed (cells), and how many
    # rows and columns are read to measure it. Twin of relief/steps.ts.
    PLATEAU_CELLS = 2
    MAX_PLATEAU_RADIUS = 6
    PLATEAU_SAMPLES = 120

    def initialize(terrain, heights: nil)
      @terrain = terrain
      @raw = heights
    end

    def at(lng, lat)
      load_grid
      mean_at(*cell(lng, lat))
    end

    # The same, gliding from node to node instead of jumping to the nearest:
    # on a slope the nearest node of a metre grid is up to half a metre away,
    # several centimetres too high or too low, and two stakes are compared to
    # the centimetre (FieldDay::Staking).
    def between(lng, lat)
      load_grid
      x, y = Mercator.forward(lng.to_f, lat.to_f)
      col, row = (x - @terrain.west) / @terrain.step, (@terrain.north - y) / @terrain.step
      c, r = col.floor, row.floor
      nodes = [ [ c, r ], [ c + 1, r ], [ c, r + 1 ], [ c + 1, r + 1 ] ].map { |at| plateau_radii ? level_of(*at) : mean_at(*at) }
      return level_at(lng, lat) if nodes.any?(&:nil?)

      u, v = col - c, row - r
      (nodes[0] * (1 - u) + nodes[1] * u) * (1 - v) + (nodes[2] * (1 - u) + nodes[3] * u) * v
    end

    # The same, with the steps of the relief turned back into slopes: a mean
    # as wide as its plateaus, twice (one triangular mean).
    def level_at(lng, lat)
      load_grid
      plateau_radii ? level_of(*cell(lng, lat)) : at(lng, lat)
    end

    private
      # The mean of the known nodes around a node, nil outside the grid.
      def mean_at(c, r)
        return nil if c.negative? || r.negative? || c >= @cols || r >= @rows

        values = ((r - @radius)..(r + @radius)).flat_map do |rr|
          ((c - @radius)..(c + @radius)).filter_map do |cc|
            next if rr.negative? || cc.negative? || rr >= @rows || cc >= @cols
            v = @raw[rr * @cols + cc]
            v unless v.nil? || v == @nodata
          end
        end
        values.empty? ? nil : @z_min + values.sum.to_f / values.size * @z_unit
      end

      def level_of(c, r)
        return nil if c.negative? || r.negative? || c >= @cols || r >= @rows

        reach_c, reach_r = plateau_radii.map { _1 * 2 }
        total = weights = 0.0
        ([ r - reach_r, 0 ].max..[ r + reach_r, @rows - 1 ].min).each do |rr|
          ([ c - reach_c, 0 ].max..[ c + reach_c, @cols - 1 ].min).each do |cc|
            v = @raw[rr * @cols + cc]
            next if v.nil? || v == @nodata

            weight = (reach_c + 1 - (cc - c).abs) * (reach_r + 1 - (rr - r).abs)
            total += v * weight
            weights += weight
          end
        end
        weights.zero? ? nil : @z_min + total / weights * @z_unit
      end

      # [columns, rows] of the mean that undoes the steps, nil when there are none.
      # Both ways: a plain slope facing east is level from north to south, yet has no steps.
      def plateau_radii
        return @plateau_radii if defined?(@plateau_radii)

        runs = [ mean_run(1, 0), mean_run(0, 1) ]
        @plateau_radii = runs.min < PLATEAU_CELLS ? nil : runs.map { |run| (run / 2).ceil.clamp(1, MAX_PLATEAU_RADIUS) }
      end

      def mean_run(dc, dr)
        # Whole lines along the way measured, a sample of them across it.
        across, along = dc == 1 ? [ @rows, @cols ] : [ @cols, @rows ]
        pairs = changes = 0
        (0...across).step([ across / PLATEAU_SAMPLES, 1 ].max) do |line|
          (0...(along - 1)).each do |i|
            c, r = dc == 1 ? [ i, line ] : [ line, i ]
            a = @raw[r * @cols + c]
            b = @raw[(r + dr) * @cols + c + dc]
            next if a == @nodata || b == @nodata

            pairs += 1
            changes += 1 if a != b
          end
        end
        [ pairs / [ changes, 1 ].max.to_f, 2.0 * MAX_PLATEAU_RADIUS ].min
      end

      def cell(lng, lat)
        x, y = Mercator.forward(lng.to_f, lat.to_f)
        [ ((x - @terrain.west) / @terrain.step).round, ((@terrain.north - y) / @terrain.step).round ]
      end

      def load_grid
        return if @cols

        @raw ||= @terrain.grid.download.unpack("v*")
        @cols = @terrain.cols
        @rows = @terrain.rows
        @nodata = @terrain.nodata || Raster::NODATA
        @z_min = @terrain.z_min.to_f
        @z_unit = (@terrain.z_unit || Raster::Z_UNIT).to_f
        @radius = (RADIUS_M / @terrain.cell_size_m.to_f).round.clamp(0, 3)
      end
  end
end

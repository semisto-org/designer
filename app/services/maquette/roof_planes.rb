module Maquette
  # The flat slopes of a roof, found in the heights measured on it: each cell
  # looks at its neighbours, the calmest ones start a slope that grows as long
  # as its neighbours lie on it. Slopes then turn to follow the walls, the way
  # roofs are built, and near-level ones become level.
  #
  # Cells are given as parallel arrays (`xs`, `ys`, `zs`, metres) with their
  # place on the grid (`cols`, `rows`).
  class RoofPlanes
    # z = a·x + b·y + c
    Plane = Struct.new(:a, :b, :c) do
      def at(x, y) = (a * x) + (b * y) + c
      def slope = Math.hypot(a, b)
    end

    # The least-squares plane of cells added one by one.
    class Sums
      attr_reader :n

      def initialize
        @n = 0
        @x = @y = @z = @xx = @xy = @yy = @xz = @yz = @zz = 0.0
      end

      def add(x, y, z)
        @n += 1
        @x += x
        @y += y
        @z += z
        @xx += x * x
        @xy += x * y
        @yy += y * y
        @xz += x * z
        @yz += y * z
        @zz += z * z
        self
      end

      # What a level surface leaves unexplained (sum of squares), and what one
      # that climbs along (ux, uy) does.
      def level_error = [ @zz - (@z * @z / @n), 0.0 ].max

      def error_along(ux, uy)
        s = (ux * @x) + (uy * @y)
        ss = (ux * ux * @xx) + (2 * ux * uy * @xy) + (uy * uy * @yy) - (s * s / @n)
        return level_error if ss < 1e-6

        sz = (ux * @xz) + (uy * @yz) - (s * @z / @n)
        [ level_error - (sz * sz / ss), 0.0 ].max
      end

      def plane
        sxx = @xx - (@x * @x / @n)
        syy = @yy - (@y * @y / @n)
        sxy = @xy - (@x * @y / @n)
        sxz = @xz - (@x * @z / @n)
        syz = @yz - (@y * @z / @n)
        det = (sxx * syy) - (sxy * sxy)
        return level if det < 1e-6

        a = ((sxz * syy) - (syz * sxy)) / det
        b = ((syz * sxx) - (sxz * sxy)) / det
        Plane.new(a, b, (@z - (a * @x) - (b * @y)) / @n)
      end

      # The best plane that only climbs along (ux, uy).
      def plane_along(ux, uy)
        s = (ux * @x) + (uy * @y)
        ss = (ux * ux * @xx) + (2 * ux * uy * @xy) + (uy * uy * @yy) - (s * s / @n)
        return level if ss < 1e-6

        sz = (ux * @xz) + (uy * @yz) - (s * @z / @n)
        climb = sz / ss
        Plane.new(climb * ux, climb * uy, (@z - (climb * s)) / @n)
      end

      def level = Plane.new(0.0, 0.0, @z / @n)
    end

    # How far from a slope a cell may lie and still belong to it: the survey
    # is good to about 12 cm, a roof has tiles, gutters and moss.
    REACH = 0.3
    # How different its own tilt may be.
    TILT = 0.4
    CALM = 0.25
    MIN_CELLS = 7
    MAX_PLANES = 12
    # Under about 5°, water still runs off but the eye sees it level.
    LEVEL = 0.09
    # How far (radians) from a wall's direction a slope is turned onto it.
    TURN = 0.3

    attr_reader :planes, :labels

    def initialize(xs, ys, zs, cols, rows, axis:)
      @xs = xs
      @ys = ys
      @zs = zs
      @axis = axis
      @near = neighbours(cols, rows)
      @labels = Array.new(xs.size)
      @planes = []
    end

    def call
      grow_all
      regularise
      merge_twins
      settle_leftovers
      self
    end

    private
      def neighbours(cols, rows)
        at = {}
        cols.each_index { |i| at[(rows[i] << 20) | cols[i]] = i }
        cols.each_index.map do |i|
          c = cols[i]
          r = rows[i]
          [ at[((r - 1) << 20) | c], at[(r << 20) | (c - 1)], at[(r << 20) | (c + 1)], at[((r + 1) << 20) | c],
            at[((r - 1) << 20) | (c - 1)], at[((r - 1) << 20) | (c + 1)], at[((r + 1) << 20) | (c - 1)], at[((r + 1) << 20) | (c + 1)] ].compact
        end
      end

      def grow_all
        tilts = Array.new(@xs.size)
        calm = @xs.each_index.filter_map do |i|
          next if @near[i].size < 5

          sums = Sums.new.add(@xs[i], @ys[i], @zs[i])
          @near[i].each { |j| sums.add(@xs[j], @ys[j], @zs[j]) }
          plane = tilts[i] = sums.plane
          worst = (@near[i] + [ i ]).map { |j| (@zs[j] - plane.at(@xs[j], @ys[j])).abs }.max
          [ worst, i ] if worst < CALM
        end
        calm.sort!
        calm.each do |_, seed|
          next if @labels[seed]
          break if @planes.size >= MAX_PLANES

          grow(seed, tilts)
        end
      end

      def grow(seed, tilts)
        index = @planes.size
        plane = tilts[seed]
        sums = Sums.new
        queue = [ seed ]
        seen = { seed => true }
        members = []
        refit_at = 12
        while (i = queue.shift)
          next if @labels[i] || (@zs[i] - plane.at(@xs[i], @ys[i])).abs > REACH
          tilt = tilts[i]
          next if tilt && Math.hypot(tilt.a - plane.a, tilt.b - plane.b) > TILT

          members << i
          sums.add(@xs[i], @ys[i], @zs[i])
          if members.size >= refit_at
            plane = sums.plane
            refit_at *= 2
          end
          @near[i].first(4).each { |j| seen[j] ||= queue.push(j) && true unless seen[j] || @labels[j] }
        end
        return if members.size < MIN_CELLS

        members.each { |i| @labels[i] = index }
        @planes << sums.plane
        (@sums ||= []) << sums
      end

      def regularise
        @planes.each_with_index do |plane, k|
          @planes[k] =
            if plane.slope < LEVEL then @sums[k].level
            else
              direction = Math.atan2(plane.b, plane.a)
              quarter = Math::PI / 2
              wall = @axis + (((direction - @axis) / quarter).round * quarter)
              (direction - wall).abs <= TURN ? @sums[k].plane_along(Math.cos(wall), Math.sin(wall)) : plane
            end
        end
      end

      # Two halves of one slope on either side of a chimney or a dormer.
      def merge_twins
        @planes.each_index do |k|
          (0...k).each do |j|
            next unless @planes[j] && @planes[k]
            next if Math.hypot(@planes[j].a - @planes[k].a, @planes[j].b - @planes[k].b) > 0.1

            cells = @labels.each_index.select { |i| @labels[i] == k }
            next if cells.empty?
            gap = cells.sum { |i| @zs[i] - @planes[j].at(@xs[i], @ys[i]) } / cells.size
            next if gap.abs > 0.25

            cells.each { |i| @labels[i] = j }
            @planes[k] = nil
          end
        end
      end

      # Chimneys, dormers and edges: with the slope that passes nearest, as
      # long as it passes near.
      def settle_leftovers
        @labels.each_index do |i|
          next if @labels[i]

          best = @planes.each_index.select { |k| @planes[k] }.min_by { |k| (@zs[i] - @planes[k].at(@xs[i], @ys[i])).abs }
          @labels[i] = best if best && (@zs[i] - @planes[best].at(@xs[i], @ys[i])).abs < 0.8
        end
      end
  end
end

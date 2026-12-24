module Maquette
  # One building of the model: its official footprint, the heights measured in
  # it, and the roof they draw (Roof).
  class BuildingFit
    # `x`, `y`: the footprint's reference point; face coordinates are relative
    # to it. `ground`: the land's height there
    # (its lowest side); `measured`: false when the survey does not
    # show the building (built since, or too small for a 1 m grid). `colours`:
    # one RGB per face, set by who reads the photo.
    Building = Struct.new(:id, :kind, :x, :y, :ground, :faces, :measured, :colours, keyword_init: true)

    # Under this, what the survey saw is a lawn: the building came after it.
    STANDING = 1.6
    # Cells this close to the wall mix the roof and the garden.
    EDGE = 0.35
    USUAL = { "ANE" => 2.8, "CPE" => 2.5 }.freeze
    USUAL_HEIGHT = 5.5
    TALLEST = 120.0

    def initialize(terrain, surface)
      @terrain = terrain
      @surface = surface
      @frame = surface.frame
    end

    # `rings`: outer ring then courtyards, closed, in the grids' metres.
    # Nil where the land's height is not known.
    def call(id:, kind:, rings:)
      x0, y0 = rings.first.first.map(&:round)
      rings = rings.map { |ring| tidy(ring).map { |x, y| [ x - x0, y - y0 ] } }.select { |ring| ring.size > 3 }
      return if rings.empty?

      cells = read(rings, x0, y0)
      return if cells[:ground].empty?

      ground = cells[:ground].min
      heights = cells[:zs].map { |z| z - ground }
      middle = cells[:above].sort[cells[:above].size / 2]
      measured = heights.size >= 6 && middle > STANDING && middle < TALLEST
      faces = measured ? Roof.fit(rings, cells[:xs], cells[:ys], heights, cells[:cols], cells[:rows]) : Roof.level(rings, USUAL.fetch(kind, USUAL_HEIGHT))
      Building.new(id:, kind:, x: x0, y: y0, ground:, faces:, measured:)
    end

    private
      # Without the points a survey leaves every few centimetres.
      def tidy(ring)
        kept = ring.each_with_object([]) { |p, out| out << p if out.empty? || Math.hypot(p[0] - out.last[0], p[1] - out.last[1]) > 0.15 }
        kept.pop if kept.size > 1 && Math.hypot(kept.first[0] - kept.last[0], kept.first[1] - kept.last[1]) <= 0.15
        # One at a time, each against the points still there: on a round tower
        # every point is nearly straight between its two neighbours.
        i = 0
        while i < kept.size
          if kept.size > 4 && straight?(kept[i - 1], kept[i], kept[(i + 1) % kept.size])
            kept.delete_at(i)
          else
            i += 1
          end
        end
        kept + [ kept.first ]
      end

      def straight?(before, point, after)
        dx = after[0] - before[0]
        dy = after[1] - before[1]
        length = Math.hypot(dx, dy)
        length > 0.01 && (((point[0] - before[0]) * dy) - ((point[1] - before[1]) * dx)).abs / length < 0.06
      end

      def read(rings, x0, y0)
        out = { xs: [], ys: [], zs: [], cols: [], rows: [], above: [], ground: [] }
        outer = rings.first
        west, east = outer.map(&:first).minmax
        south, north = outer.map(&:last).minmax
        first_col = @frame.col_of(x0 + west) - 1
        width = @frame.col_of(x0 + east) + 2 - first_col
        ((@frame.row_of(y0 + north) - 1)..(@frame.row_of(y0 + south) + 1)).each do |row|
          land = @terrain.read(first_col, row, width)
          y = @frame.y_of(row) - y0
          spans = Rings.crossings(rings, y)
          # The land right around the walls: the lowest side is where they stand.
          next if spans.empty? && !(south..north).cover?(y)

          tops = nil
          width.times do |k|
            x = @frame.x_of(first_col + k) - x0
            span = spans.find { |from, to| x.between?(from - 0.5, to + 0.5) } or next
            out[:ground] << land[k] if land[k]
            next unless x.between?(span[0] + EDGE, span[1] - EDGE)

            tops ||= @surface.read(first_col, row, width)
            next unless tops[k] && land[k]

            out[:xs] << x
            out[:ys] << y
            out[:zs] << tops[k]
            out[:cols] << k
            out[:rows] << row - @frame.row_of(y0 + north) + 1
            out[:above] << tops[k] - land[k]
          end
        end
        out
      end
  end
end

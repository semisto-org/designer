module Maquette
  # Every tree and tall shrub of a square of land, one by one: the tops of
  # what stands above the ground, away from the buildings, each with its
  # height, the width of its crown and its colour seen from the air.
  #
  # In a wood seen at 1 m, neighbouring crowns merge: a top is one the
  # surface shows, not a trunk somebody counted.
  class Trees
    Tree = Struct.new(:x, :y, :ground, :height, :radius, :colour, :evergreen)

    # Below: tall grass, crops, garden furniture.
    LOWEST = 2.2
    # Above: pylons, masts, cranes.
    TALLEST = 45.0
    MARGIN = 9
    # How far a crown is looked for around its top.
    WIDEST = 8
    WAYS = [ [ 1, 0 ], [ 0, 1 ], [ -1, 0 ], [ 0, -1 ], [ 1, 1 ], [ -1, 1 ], [ -1, -1 ], [ 1, -1 ] ].freeze
    # A pylon or a mast: tall, narrow, and standing alone.
    MAST = { height: 12, slender: 0.115, alone: 20 }.freeze
    # Within this of a wall, a height is the building's.
    WALL = 1.2

    def initialize(terrain, surface, summer:, spring: nil)
      @terrain = terrain
      @surface = surface
      @frame = surface.frame
      @summer = summer
      @spring = spring
    end

    # `box`: a square in the frame's metres; `inside`: rings of the commune;
    # `buildings`: rings of the footprints around.
    def in(box, inside:, buildings:)
      col = @frame.col_of(box[0]) - MARGIN
      row = @frame.row_of(box[3]) - MARGIN
      width = (box[2] - box[0]).round + (2 * MARGIN)
      height = (box[3] - box[1]).round + (2 * MARGIN)
      above, smooth, tops = peaks(col, row, width, height)
      return [] unless tops

      built = mask(buildings, col, row, width, height, WALL)
      own = mask(inside, col, row, width, height, 0)
      found = []
      at = -1
      while (at = tops.index("\xFF".b, at + 1))
        next if built.getbyte(at) == 1 || own.getbyte(at).zero?

        i = at % width
        j = at / width
        next unless i.between?(MARGIN, width - MARGIN - 1) && j.between?(MARGIN, height - MARGIN - 1)

        top = above.byteslice(at * 4, 4).unpack1("e")
        # A wire or a bird: nothing around it stands with it.
        next if top > TALLEST || smooth.byteslice(at * 4, 4).unpack1("e") < top * 0.45

        found << [ top, i, j ]
      end
      tops = spaced(found)
      tops.filter_map do |top, i, j|
        radius = crown(above, width, top, i, j)
        tree(top, col + i, row + j, radius) unless mast?(top, i, j, radius, tops)
      end
    end

    private
      def peaks(col, row, width, height)
        land, top = [ @terrain, @surface ].map { |grid| grid.window(col, row, width, height) }
        above = ((land > 0) & (top > 0)).ifthenelse((top * HeightGrid::UNIT) - (land * HeightGrid::UNIT), 0).cast(:float).copy_memory
        smooth = above.gaussblur(0.8).cast(:float).copy_memory
        tops = (smooth == smooth.rank(5, 5, 24)) & (above > LOWEST)
        [ above.write_to_memory, smooth.write_to_memory, tops.write_to_memory ]
      end

      # One byte per cell: 1 inside one of the shapes (each a list of rings),
      # grown by `reach`.
      def mask(shapes, col, row, width, height, reach)
        out = "\0".b * (width * height)
        shapes.each do |rings|
          south, north = rings.first.map(&:last).minmax
          first = [ @frame.row_of(north + reach) - row, 0 ].max
          last = [ @frame.row_of(south - reach) - row, height - 1 ].min
          (first..last).each do |j|
            y = @frame.y_of(row + j)
            lines = reach.zero? ? [ y ] : [ y - reach, y, y + reach ]
            lines.flat_map { |line| Rings.crossings(rings, line) }.each do |from, to|
              a = [ (from - reach - @frame.x_of(col)).ceil, 0 ].max
              b = [ (to + reach - @frame.x_of(col)).floor, width - 1 ].min
              out[(j * width) + a, b - a + 1] = "\1".b * (b - a + 1) if b >= a
            end
          end
        end
        out
      end

      # The bumps of one crown count once: a top gives way to a higher one
      # closer than its own crown.
      def spaced(found)
        kept = Hash.new { |hash, key| hash[key] = [] }
        found.sort_by { |top, *| -top }.select do |top, i, j|
          near = 1.4 + (top * 0.09)
          taken = (-1..1).any? do |di|
            (-1..1).any? { |dj| kept.fetch([ (i / 6) + di, (j / 6) + dj ], nil)&.any? { |x, y| Math.hypot(x - i, y - j) < near } }
          end
          kept[[ i / 6, j / 6 ]] << [ i, j ] unless taken
          !taken
        end
      end

      def tree(top, col, row, radius)
        ground = @terrain.read(col, row, 1).first or return
        cells = [ [ 0, 0 ], [ 1, 0 ], [ -1, 0 ], [ 0, 1 ], [ 0, -1 ], [ 1, 1 ], [ -1, -1 ], [ 1, -1 ], [ -1, 1 ] ].map { |di, dj| [ col + di, row + dj ] }
        colour = @summer.colour(cells) || [ 72, 92, 52 ]
        return if bare?(colour)

        Tree.new(@frame.x_of(col), @frame.y_of(row), ground, top, radius, colour, evergreen?(@spring&.colour(cells)))
      end

      # The crown's radius as the survey shows it: from the top outwards, to
      # where it falls away or where the next crown rises. The middle of eight
      # directions, so one open side does not count for all.
      def crown(above, width, top, i, j)
        reach = WAYS.map do |di, dj|
          step = Math.hypot(di, dj)
          lowest = top
          steps = (1..(WIDEST / step).floor).take_while do |k|
            here = above.byteslice((((j + (dj * k)) * width) + i + (di * k)) * 4, 4).unpack1("e")
            falls = here < top * 0.45 || here > lowest + 0.8
            lowest = [ lowest, here ].min
            !falls
          end
          (steps.size + 0.5) * step
        end
        reach.sort[4].clamp(0.9, WIDEST)
      end

      def mast?(top, i, j, radius, tops)
        return false if top < MAST[:height] || radius > top * MAST[:slender]

        tops.count { |_, x, y| Math.hypot(x - i, y - j) < MAST[:alone] } <= 2
      end

      # Without green on the summer photo, which is newer than the survey:
      # felled since, or never a tree. Pale (a heap of straw), or a plain grey
      # (a bridge, a wall, a parked train); a copper beech is dark and red.
      def bare?(rgb)
        red, green, blue = rgb
        light = rgb.sum / 3
        return true if light > 115 && (2 * green) - red - blue < 12

        light > 45 && (2 * green) - red - blue < 12 && rgb.max - rgb.min <= rgb.max * 0.13
      end

      # Green in early spring, before the leaves come out.
      def evergreen?(rgb)
        return false unless rgb

        red, green, blue = rgb
        green > red * 1.12 && green >= blue && green < 130
      end
  end
end

module Maquette
  # The ponds, basins, canals and wide rivers of the official map, each laid at
  # the level the survey gives its banks: the laser hardly comes back from
  # water, so the land grid is drawn between them there.
  class Water
    # `points`: one list per ring (the outer one, then its islands) of
    # [x, y, height]; `cells` are some of its own, to read its colour on.
    Surface = Data.define(:id, :kind, :points, :cells)

    MIN_AREA = 15
    SAMPLES = 400
    # Within this between low and high banks (metres), the water lies flat;
    # beyond, it runs down a slope and follows its banks.
    FLAT = 1.0
    REACH = 3

    def initialize(terrain)
      @terrain = terrain
      @frame = terrain.frame
    end

    # Nil for what is too small, or where the survey has nothing.
    def call(id:, kind:, rings:)
      area = Rings.area(rings.first)
      return if area < MIN_AREA

      cells = cells_in(rings, area)
      heights = cells.filter_map { |col, row| @terrain.read(col, row, 1).first }.sort
      return if heights.empty?

      level = heights[heights.size / 5]
      flat = heights[heights.size * 4 / 5] - level <= FLAT
      points = rings.map { |ring| ring[0...-1].map { |x, y| [ x, y, flat ? level : (bank(x, y) || level) ] } }
      Surface.new(id:, kind:, points:, cells:)
    end

    private
      def cells_in(rings, area)
        south, north = rings.first.map(&:last).minmax
        step = Math.sqrt(area.fdiv(SAMPLES)).ceil
        found = (@frame.row_of(north)..@frame.row_of(south)).step(step).flat_map do |row|
          Rings.crossings(rings, @frame.y_of(row)).flat_map { |from, to| (@frame.col_of(from + 0.5)..@frame.col_of(to - 0.5)).step(step).map { |col| [ col, row ] } }
        end
        found.presence || [ [ @frame.col_of(rings.first[0][0]), @frame.row_of(rings.first[0][1]) ] ]
      end

      # The lowest land close by: the foot of the bank.
      def bank(x, y)
        col = @frame.col_of(x)
        row = @frame.row_of(y)
        (-REACH..REACH).step(1).flat_map { |k| @terrain.read(col - REACH, row + k, (REACH * 2) + 1) }.compact.min
      end
  end
end

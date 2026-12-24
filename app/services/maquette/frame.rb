module Maquette
  # The ground a model covers: a box of whole metres in the region's own
  # coordinates, seen as a grid of 1 m cells, and the way from there to the
  # map's tiles.
  class Frame
    # Between two points whose place on the map is computed exactly.
    MESH = 500.0
    WORLD = 2 * Providers::TileMath::ORIGIN

    attr_reader :srid, :west, :south, :east, :north, :cols, :rows

    # `box`: [west, south, east, north]; `offset`: where the survey's cells
    # start (0.5: their centres are whole metres).
    def initialize(box, srid:, offset: 0.0)
      @srid = srid
      @west = (box[0] - offset).floor + offset
      @south = (box[1] - offset).floor + offset
      @east = (box[2] - offset).ceil + offset
      @north = (box[3] - offset).ceil + offset
      @cols = (@east - @west).round
      @rows = (@north - @south).round
    end

    def box = [ west, south, east, north ]
    def x_of(col) = @west + col + 0.5
    def y_of(row) = @north - row - 0.5
    def col_of(x) = (x - @west).floor
    def row_of(y) = (@north - y).floor

    # Place in the world's Web Mercator square, from 0 to 1 (x eastward,
    # y southward): multiplied by 2^z, a tile's number and the place in it.
    def world(x, y)
      mesh = mesh_points
      u = ((x - @west) / MESH).clamp(0, @across - 1e-9)
      v = ((y - @south) / MESH).clamp(0, @up - 1e-9)
      i = u.floor
      j = v.floor
      u -= i
      v -= j
      a, b, c, d = mesh[(j * (@across + 1)) + i], mesh[(j * (@across + 1)) + i + 1], mesh[((j + 1) * (@across + 1)) + i], mesh[((j + 1) * (@across + 1)) + i + 1]
      [ 0, 1 ].map { |k| ((1 - v) * (((1 - u) * a[k]) + (u * b[k]))) + (v * (((1 - u) * c[k]) + (u * d[k]))) }
    end

    # The box of the frame in Web Mercator metres.
    def mercator_box
      points = mesh_points
      xs = points.map(&:first).minmax
      ys = points.map(&:last).minmax
      half = WORLD / 2
      [ (xs[0] * WORLD) - half, half - (ys[1] * WORLD), (xs[1] * WORLD) - half, half - (ys[0] * WORLD) ]
    end

    private
      def mesh_points
        @mesh_points ||= begin
          @across = [ ((@east - @west) / MESH).ceil, 1 ].max
          @up = [ ((@north - @south) / MESH).ceil, 1 ].max
          sql = ApplicationRecord.sanitize_sql([ <<~SQL.squish, { west: @west, south: @south, mesh: MESH, across: @across, up: @up, srid: @srid } ])
            SELECT ST_X(p), ST_Y(p) FROM (
              SELECT i, j, ST_Transform(ST_SetSRID(ST_MakePoint(:west + i * :mesh, :south + j * :mesh), :srid), 3857) AS p
              FROM generate_series(0, :up) j, generate_series(0, :across) i
            ) mesh ORDER BY j, i
          SQL
          ApplicationRecord.connection.select_rows(sql).map { |x, y| [ (x.to_f / WORLD) + 0.5, 0.5 - (y.to_f / WORLD) ] }
        end
      end
  end
end

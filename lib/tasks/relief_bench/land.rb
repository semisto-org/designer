module ReliefBench
  # The invented land of the 3D bench (`bin/rails relief:bench`): a side of a
  # Belgian valley, falling south from the plateau to a stream, 4 % at the top
  # and 15 % at the steepest, with a talweg across it, a lane above, a house on
  # its terrace, hedges, a wood and a few neighbours.
  #
  # It has the interface of Providers::ArcgisElevation, so the real import
  # (Relief::TerrainImport) writes the same four files at the same sizes as for
  # a map in Wallonia; every value comes from the formulas below. Distances are
  # metres from the middle of the land, x to the east and y to the north.
  class Land
    CENTER = [ 4.9615, 50.3187 ].freeze
    ADDRESS = "Dorinne, Yvoir".freeze

    # About a hectare and a half.
    OUTLINE = [
      [ -78, 56 ], [ -40, 61 ], [ 0, 65 ], [ 38, 67 ], [ 66, 65 ], [ 71, 20 ],
      [ 64, -30 ], [ 30, -46 ], [ -12, -52 ], [ -54, -46 ], [ -80, -28 ], [ -83, 14 ]
    ].freeze

    # Wallonia's land cover classes (db/seeds: relief.landcover_classes).
    CLASSES = { road: 1, building: 2, bare: 4, water: 5, crop: 6, meadow: 7, conifers: 8, broadleaf: 9, scrub: 90 }.freeze
    # What each class looks like from a plane in summer.
    COLOURS = {
      1 => [ 138, 135, 131 ], 2 => [ 128, 88, 74 ], 4 => [ 150, 128, 98 ], 5 => [ 62, 78, 72 ], 6 => [ 186, 168, 112 ],
      7 => [ 112, 138, 72 ], 8 => [ 42, 66, 44 ], 9 => [ 62, 92, 48 ], 90 => [ 84, 110, 58 ]
    }.freeze

    # A gabled volume: middle, length and width, turned anticlockwise (degrees), height of the gutters and of the ridge.
    Building = Data.define(:kind, :x, :y, :length, :width, :turn, :eaves, :ridge) do
      # [ along the ridge, across it ] of a point, from the middle.
      def local(px, py)
        angle = turn * Math::PI / 180
        dx = px - x
        dy = py - y
        [ dx * Math.cos(angle) + dy * Math.sin(angle), -dx * Math.sin(angle) + dy * Math.cos(angle) ]
      end

      def corners
        angle = turn * Math::PI / 180
        [ [ -1, -1 ], [ 1, -1 ], [ 1, 1 ], [ -1, 1 ] ].map do |a, b|
          along = a * length / 2.0
          across = b * width / 2.0
          [ x + along * Math.cos(angle) - across * Math.sin(angle), y + along * Math.sin(angle) + across * Math.cos(angle) ]
        end
      end
    end

    HOUSE = Building.new("house", -46, 41, 13.0, 8.0, 4, 4.8, 8.2)
    NEIGHBOURS = [
      Building.new("house", -122, 86, 12.0, 8.5, 3, 5.0, 8.6), Building.new("farm_auxiliary", -158, 98, 26.0, 12.0, 8, 4.5, 8.0),
      Building.new("house", -171, 58, 14.0, 9.0, 5, 5.2, 9.0), Building.new("house", 58, 95, 13.0, 8.0, -3, 4.8, 8.2),
      Building.new("shed", 76, 99, 6.0, 5.0, -3, 2.4, 3.6), Building.new("house", 122, 90, 11.0, 9.0, -8, 5.0, 8.4)
    ].freeze

    BUILDINGS = [ HOUSE, *NEIGHBOURS ].freeze

    Tree = Data.define(:name, :species, :x, :y, :height, :crown, :girth)

    # The trees already on the land.
    TREES = [
      Tree.new("Le grand noyer", "Juglans regia", -19, 31, 13.0, 12.0, 190), Tree.new("Chêne de la lisière", "Quercus robur", -70, -24, 19.0, 14.0, 310),
      Tree.new("Vieux pommier", "Malus domestica", 27, 45, 6.5, 7.0, 120), Tree.new("Vieux pommier", "Malus domestica", 39, 50, 6.0, 6.5, 110),
      Tree.new("Vieux pommier", "Malus domestica", 51, 46, 5.5, 6.0, 105), Tree.new("Poirier haute-tige", "Pyrus communis", 58, 34, 9.0, 5.5, 130),
      Tree.new("Merisier", "Prunus avium", 62, 8, 15.0, 9.0, 160), Tree.new("Aulne du bas", "Alnus glutinosa", -9, -46, 12.0, 6.5, 110),
      Tree.new("Aulne du bas", "Alnus glutinosa", 1, -44, 13.0, 7.0, 125), Tree.new("Saule marsault", "Salix caprea", -23, -43, 7.0, 7.0, 95),
      Tree.new("Bouleau", "Betula pendula", -75, 24, 14.0, 6.5, 100)
    ].freeze

    # Hedges: a line, its height and its width.
    HEDGE_WEST = [ [ -80, 50 ], [ -81.5, 14 ], [ -78.5, -20 ] ].freeze
    HEDGES = [
      [ HEDGE_WEST, 2.8, 2.0 ],
      [ [ [ -290, 82 ], [ -240, 82 ], [ -186, 79 ] ], 2.2, 1.8 ],
      [ [ [ -132, 60 ], [ -128, -10 ], [ -134, -80 ] ], 4.5, 3.0 ],
      [ [ [ -134, -80 ], [ -70, -84 ], [ -20, -88 ] ], 4.0, 3.0 ]
    ].freeze

    LANE_HALF_WIDTH_M = 1.9
    # Slope of the valley side, by metres down from the edge of the plateau.
    SLOPES = [ [ -400, 0.02 ], [ -20, 0.035 ], [ 12, 0.045 ], [ 70, 0.12 ], [ 95, 0.15 ], [ 128, 0.14 ], [ 160, 0.05 ], [ 180, 0.0 ], [ 196, -0.03 ], [ 260, -0.14 ], [ 600, -0.1 ] ].freeze
    STREAM_AT = 180
    TOP_M = 231.0

    TEXTURE_MAX_PX = Providers::ArcgisElevation::TEXTURE_MAX_PX
    # Pixels per cell of the painted ortho before it is enlarged (Wallonia's own shows 25 cm).
    TEXTURE_DETAIL = 2

    # WGS84 of a point of the land.
    def self.lng_lat(x, y)
      cx, cy = Relief::Mercator.forward(*CENTER)
      scale = Math.cos(CENTER.last * Math::PI / 180)
      Relief::Mercator.inverse(cx + x / scale, cy + y / scale).map { |value| value.round(7) }
    end

    # Metres from a point to a segment.
    def self.distance(x, y, from, to)
      dx = to[0] - from[0]
      dy = to[1] - from[1]
      t = (((x - from[0]) * dx + (y - from[1]) * dy) / (dx**2 + dy**2).to_f).clamp(0, 1)
      Math.hypot(x - from[0] - t * dx, y - from[1] - t * dy)
    end

    def initialize
      @cx, @cy = Relief::Mercator.forward(*CENTER)
      @scale = Math.cos(CENTER.last * Math::PI / 180)
      @drops = tabulate_drops
      @memo = {}
    end

    def key = "relief_bench"
    def label = "Relief inventé (banc d'essai)"
    def attribution = "Relief inventé pour le banc d'essai de la vue 3D, pas un vrai terrain"
    def chunk_size = 50_000
    def threads = 1
    def dataset?(name) = %i[terrain surface landcover texture].include?(name.to_sym)
    def dataset_label(name) = "#{label} (#{name})"

    # Both maps ask for the same cells: each value is worked out once.
    def sample(name, points, _extent)
      @memo[[ name.to_sym, points.first, points.last, points.size ]] ||= points.map do |east, north|
        x = (east - @cx) * @scale
        y = (north - @cy) * @scale
        case name.to_sym
        when :terrain then ground(x, y).round(2)
        when :surface then (ground(x, y) + above(x, y)).round(2)
        when :landcover then cover(x, y)
        end
      end
    end

    # The ortho, as large as the region's: colours by land cover, light on the
    # surface model, mottled meadows, crop rows and grain.
    def texture(extent, max_px: TEXTURE_MAX_PX)
      @memo[[ :texture, extent, max_px ]] ||= paint(extent, max_px)
    end

    # Height of the ground (m).
    def ground(x, y)
      z = hillside(x, y)
      # The house stands on a level terrace.
      along, across = HOUSE.local(x, y)
      out = Math.hypot([ along.abs - HOUSE.length / 2 - 2.5, 0 ].max, [ across.abs - HOUSE.width / 2 - 2.5, 0 ].max)
      z += (hillside(HOUSE.x, HOUSE.y) - z) * (1 - smooth(out / 7)) if out < 7
      # The lane is level across, a little sunk, between two banks.
      beside = (y - lane(x)).abs - LANE_HALF_WIDTH_M
      z += (hillside(x, lane(x)) - 0.35 - z) * (1 - smooth(beside / 2.8)) if beside < 2.8
      z + 0.03 * (chance((x * 2).round, (y * 2).round, 1) - 0.5)
    end

    # Height of what stands on it (m).
    def above(x, y)
      building = building_at(x, y)
      return building.eaves + (building.ridge - building.eaves) * (1 - building.local(x, y).last.abs / (building.width / 2)) if building

      [ canopy(x, y), 0.12 + 0.12 * chance(x.round, y.round, 2) ].max
    end

    # Land cover class of a point.
    def cover(x, y)
      return CLASSES[:building] if building_at(x, y)
      return CLASSES[:road] if (y - lane(x)).abs < LANE_HALF_WIDTH_M

      height = canopy(x, y)
      return conifers?(x, y) ? CLASSES[:conifers] : CLASSES[:broadleaf] if height > 3
      return CLASSES[:scrub] if height > 0.8
      return CLASSES[:water] if (down(x, y) - STREAM_AT).abs < 1.2
      return CLASSES[:bare] if (x + 178 + 0.1 * y).abs < 1.6 && y.between?(-120, lane(x))
      return CLASSES[:crop] if y > lane(x) + 14 && x.between?(-110, 40)

      CLASSES[:meadow]
    end

    # Middle of the lane, y for x.
    def lane(x) = 73 + 5 * Math.sin((x - 30) / 75.0)

    # The contour line through a point, eastwards from it: what a swale follows.
    def contour(x, y, to:, step: 4)
      level = ground(x, y)
      (x.to_i..to).step(step).map do |at|
        # The valley side falls south: the level sits between two bounds.
        low, high = y - 25, y + 25
        12.times { ground(at, (low + high) / 2.0) > level ? high = (low + high) / 2.0 : low = (low + high) / 2.0 }
        [ at, y = ((low + high) / 2.0).round(2) ]
      end
    end

    # What OpenStreetMap would tell about the surroundings, in the shape of
    # Maps::ReliefsController#buildings and #roads: this machine may be offline.
    def buildings_json
      list = BUILDINGS.each_with_index.map do |building, index|
        ring = building.corners.map { |x, y| self.class.lng_lat(x, y) }
        { id: "bench/#{index}", kind: building.kind, rings: [ [ *ring, ring.first ] ], height: nil, minHeight: nil, levels: building.eaves > 4 ? 2 : 1 }
      end
      { available: true, attribution: "Voisinage inventé (banc d'essai)", buildings: list, models: nil }
    end

    def roads_json
      lane_points = (-320..320).step(20).map { |x| [ x, lane(x) ] }
      track_points = [ [ -180, lane(-180) ], [ -178, 40 ], [ -172, -40 ], [ -166, -120 ] ]
      junction = 1 + lane_points.index { |x, _| x == -180 }
      {
        available: true, attribution: [ "Voisinage inventé (banc d'essai)" ], edges: [],
        roads: [
          road("lane", "unclassified", lane_points, nodes: (1..lane_points.size).to_a, name: "Chemin du banc", surface: "asphalt", maxspeed: 50),
          road("track", "track", track_points, nodes: [ junction, 1001, 1002, 1003 ], surface: "ground")
        ]
      }
    end

    private
      def road(id, kind, points, nodes:, name: nil, surface: nil, maxspeed: nil)
        { id: "bench/#{id}", kind:, name:, ref: nil, points: points.map { |x, y| self.class.lng_lat(x, y) }, nodes:,
          width: nil, lanes: nil, oneway: 0, surface:, maxspeed:, bridge: false, tunnel: false }
      end

      # Metres down the valley side from the edge of the plateau.
      def down(x, y) = 74 - y + 0.12 * x + 3 * Math.sin(x / 60.0)

      def hillside(x, y)
        d = down(x, y)
        z = TOP_M - drop(d) + 0.16 * Math.sin(x / 15.0 + 0.6) * Math.cos(y / 19.0)
        z -= talweg_depth(y) * Math.exp(-((x - talweg(y))**2) / (2 * 12.0**2))
        z - 0.9 * Math.exp(-((d - STREAM_AT)**2) / (2 * 2.2**2))
      end

      # The fold that gathers the water across the land.
      def talweg(y) = 11 + 0.3 * y + 6 * Math.sin(y / 27.0)
      def talweg_depth(y) = 1.5 * smooth((48 - y) / 70.0)

      def drop(d)
        at = (d + 400).clamp(0, @drops.size - 1.001)
        low = at.floor
        @drops[low] + (@drops[low + 1] - @drops[low]) * (at - low)
      end

      def tabulate_drops
        total = 0.0
        (-400..800).map do |d|
          before = SLOPES.reverse_each.find { |at, _| at <= d } || SLOPES.first
          after = SLOPES.find { |at, _| at > d } || SLOPES.last
          share = after.first == before.first ? 0 : (d - before.first).fdiv(after.first - before.first).clamp(0, 1)
          total += before.last + (after.last - before.last) * share
        end
      end

      def building_at(x, y)
        BUILDINGS.find do |building|
          next if (x - building.x).abs > 16 || (y - building.y).abs > 16

          along, across = building.local(x, y)
          along.abs <= building.length / 2 && across.abs <= building.width / 2
        end
      end

      # Top of the trees and hedges above the ground.
      def canopy(x, y)
        [ trees(x, y), hedges(x, y), wood?(x, y) ? crowns(x, y) : 0, (down(x, y) - STREAM_AT).abs < 9 ? crowns(x, y) * 0.7 : 0 ].max
      end

      def trees(x, y)
        top = 0
        TREES.each do |tree|
          radius = tree.crown / 2
          next if (x - tree.x).abs > radius || (y - tree.y).abs > radius

          top = [ top, dome(Math.hypot(x - tree.x, y - tree.y), radius, tree.height) ].max
        end
        top
      end

      def hedges(x, y)
        HEDGES.each do |line, height, width|
          half = width / 2
          line.each_cons(2) do |from, to|
            next if x < [ from[0], to[0] ].min - half || x > [ from[0], to[0] ].max + half || y < [ from[1], to[1] ].min - half || y > [ from[1], to[1] ].max + half
            return height * (0.8 + 0.2 * chance(x.round, y.round, 3)) if self.class.distance(x, y, from, to) < half
          end
        end
        0
      end

      # A broadleaved wood to the east, a stand of spruce across the stream.
      def wood?(x, y) = (x > 104 + 10 * Math.sin(y / 34.0) && y < 66) || conifers?(x, y)
      def conifers?(x, y) = down(x, y) > 214 && x < -40

      # The crowns of a wood: one tree about every 7 m, none quite like its neighbour.
      def crowns(x, y)
        col = (x / 7.0).floor
        row = (y / 7.0).floor
        top = 0
        (col - 1..col + 1).each do |i|
          (row - 1..row + 1).each do |j|
            cx = (i + 0.2 + 0.6 * chance(i, j, 4)) * 7
            cy = (j + 0.2 + 0.6 * chance(i, j, 5)) * 7
            z = dome(Math.hypot(x - cx, y - cy), 3.4 + 1.8 * chance(i, j, 6), 15 + 8 * chance(i, j, 7))
            top = z if z > top
          end
        end
        top
      end

      # Height of a rounded crown at a distance from its trunk.
      def dome(away, radius, height)
        return 0 if away >= radius

        height * (0.5 + 0.5 * Math.sqrt(1 - (away / radius)**2))
      end

      # A number between 0 and 1, always the same for the same place.
      def chance(i, j, salt) = (Math.sin(i * 127.1 + j * 311.7 + salt * 74.7) * 43_758.5453) % 1

      def smooth(t)
        t = t.clamp(0.0, 1.0)
        t * t * (3 - 2 * t)
      end

      def paint(extent, max_px)
        width = [ max_px, (max_px * extent.cols.fdiv(extent.rows)).round ].min
        height = (width * extent.rows.fdiv(extent.cols)).round
        cols = extent.cols * TEXTURE_DETAIL
        rows = extent.rows * TEXTURE_DETAIL
        cells = Array.new(cols * rows) do |index|
          x = (extent.west + (index % cols) * extent.step / TEXTURE_DETAIL - @cx) * @scale
          y = (extent.north - (index / cols) * extent.step / TEXTURE_DETAIL - @cy) * @scale
          cover(x, y)
        end
        palette = Array.new(256) { |code| COLOURS.fetch(code, COLOURS[7]) }.flatten
        colours = Vips::Image.new_from_memory(cells.pack("C*"), cols, rows, 1, :uchar)
                             .maplut(Vips::Image.new_from_memory(palette.pack("C*"), 256, 1, 3, :uchar))
        # The meadow is never one green, and every pixel has its grain.
        mottled = Vips::Image.perlin(cols, rows, cell_size: 48, seed: 7) * 0.09 + Vips::Image.perlin(cols, rows, cell_size: 9, seed: 11) * 0.07 +
                  Vips::Image.gaussnoise(cols, rows, mean: 0, sigma: 0.07, seed: 13)
        image = ((colours * (light(extent).resize(TEXTURE_DETAIL) + mottled)).resize(width.fdiv(cols), vscale: height.fdiv(rows)) +
                 Vips::Image.gaussnoise(width, height, mean: 0, sigma: 2, seed: 17)).cast(:uchar).copy(interpretation: :srgb)
        bytes = image.jpegsave_buffer(Q: 80)
        { bytes:, width: image.width, height: image.height }
      end

      # The sun from the south-west on the surface model.
      def light(extent)
        heights = (0...extent.cells).map { |index| extent.point(index) }.each_slice(chunk_size).flat_map { |points| sample(:surface, points, extent) }
        surface = Vips::Image.new_from_memory(heights.pack("f*"), extent.cols, extent.rows, 1, :float)
        east = surface.conv(Vips::Image.new_from_array([ [ -0.5, 0, 0.5 ] ]))
        south = surface.conv(Vips::Image.new_from_array([ [ -0.5 ], [ 0 ], [ 0.5 ] ]))
        lit = (east * 0.35 - south * 0.45) * 0.5 + 1
        (lit > 1.3).ifthenelse(1.3, (lit < 0.55).ifthenelse(0.55, lit))
      end
  end
end

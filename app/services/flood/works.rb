module Flood
  # The same commune, planted: hedges on banks along the contour lines of its
  # farmland and small ponds in its dry valleys, placed by one rule on the
  # whole of it (native/flood/works.c). A hypothesis to talk about, not a
  # plan: where each could really go is seen on site, with who farms there.
  # Flood::Plan goes further.
  #
  # Region setting `flood.works`: `on`, the two classes of farmland;
  # `clear_of`, the classes the works stay away from; `hedge_as`,
  # whose ground a hedge's becomes; `hedge_fall_m`, the height between two
  # hedges; `hedge_m3_per_m`, what a metre of bank and trench keeps;
  # `pond_every_ha` and `pond_m3_per_ha`, a pond's land and what it keeps of
  # each hectare.
  class Works
    PROGRAM = "works".freeze
    # What each cell of works.raw is (native/flood/works.c, plan.c).
    KINDS = { hedge: 1, pond: 2 }.freeze
    # The hedges once grown: a plant every few metres, one in
    # three a tree. Heights in metres.
    EVERY = 4.0
    TREE = { height: 9.0..13.0, radius: 2.6..3.6 }.freeze
    SHRUB = { height: 3.0..4.5, radius: 2.1..2.7 }.freeze
    GREENS = [ [ 50, 80, 46 ], [ 60, 88, 50 ], [ 46, 74, 46 ], [ 68, 92, 54 ], [ 54, 82, 52 ] ].freeze
    # 32-bit numbers for each bit of a line (slopes.h).
    ROW = 7

    # `values`: the works' settings; `free`: the share of the soils' room
    # still free as the storm begins; `doors`: the houses that storm reaches (Doors), where it is known.
    def initialize(land, settings, values, directory, free: 1, doors: nil)
      @land = land
      @settings = settings
      @values = values
      @directory = directory
      @free = free
      @doors = doors
    end

    # Places them, once channels.c has laid the streams; what it made of the commune.
    def lay(engine, outline)
      @commune = @land.mask("inside", outline) > 0
      prepare
      File.open(path("params.txt"), "a") { |file| parameters.each { |name, value| file.puts "#{name} #{value}" } }
      engine.run(self.class::PROGRAM) { |said| @made = said }
      @made
    end

    # The cells that hold water on purpose: a flood there is no flood.
    def ponds = kinds == KINDS[:pond]

    # The kinds of works that hold water back.
    def takes_in = KINDS.values_at(:hedge, :pond)

    # What they all change to the highest water; `before`: its sheet without them; `directory`: where the water with them is.
    def change(sheets, before, directory: @directory)
      Change.new(@land, sheets, directory, before:, commune: @commune, welcome: takes_in, names: (names if respond_to?(:names, true)),
        built: @settings.built_covers.compact.map(&:index), lake: @settings.water_cover&.index)
    end

    # The ground under what is planted, as a line of classes.txt.
    def grounds = [ [ first_ground, *grove ] ]

    # The plants of each tile, as the maquette's trees are written: those of
    # the commune, where the maquette stands.
    def each_tile
      tiles = Hash.new { |hash, key| hash[key] = [] }
      each_plant(Random.new(1)) { |plant| tiles[Maquette::TileFiles.locate(@land.frame.world(plant.x, plant.y))] << plant }
      tiles.each { |tile, list| yield "#{Maquette::TileFiles::ZOOM}/#{tile.join("/")}", ActiveSupport::Gzip.compress(Maquette::TileFiles.trees(list, tile, @land.frame)) }
    end

    private
      def path(name) = File.join(@directory, name)
      def raster(name, format) = Vips::Image.new_from_memory(File.binread(path(name)), @land.cols, @land.rows, 1, format)
      def kinds = @kinds ||= raster("works.raw", :uchar)

      # What the program reads beside the land.
      def prepare
        write_grounds
        write_cells("inside.raw", @commune)
      end

      def first_ground = @settings.covers.size
      def write_grounds = File.write(path("classes.txt"), grounds.map { |ground| "#{ground.join(" ")}\n" }.join, mode: "a")

      # The ground under planted trees: the topsoil of a wood, over the subsoil
      # of the field it was. Nobody has measured that young trees let more
      # water down there, so nothing is claimed.
      def grove
        wood = @settings.cover_named(@values.fetch("hedge_as"))
        [ wood.rate, wood.storage * @free, wood.roughness, farm.last.deep ]
      end

      # A mask as the programs read it: 1 or 0 for each cell.
      def write_cells(name, mask) = File.binwrite(path(name), mask.ifthenelse(1, 0).cast(:uchar).write_to_memory)

      def commune?(col, row)
        @cells ||= @commune.write_to_memory
        col.between?(0, @land.cols - 1) && row.between?(0, @land.rows - 1) && @cells.getbyte((row * @land.cols) + col).positive?
      end

      # The farmland, field then meadow.
      def farm = @values.fetch("on").map { |key| @settings.cover_named(key) }

      def parameters
        {
          farm_a: farm.first.index, farm_b: farm.last.index, hard: bits(@values.fetch("clear_of")), house_class: @settings.cover_named(@values.fetch("houses")).index,
          wood_class: first_ground,
          hedge_fall: @values.fetch("hedge_fall_m"), hedge_m3: @values.fetch("hedge_m3_per_m"), pond_ha: @values.fetch("pond_every_ha"), pond_m3: @values.fetch("pond_m3_per_ha")
        }
      end

      # Some classes of cover as a number, a bit for each.
      def bits(keys) = keys.sum { |key| 1 << @settings.cover_named(key).index }

      def each_plant(dice, &)
        each_line { |line| hedge(line, dice, &) }
      end

      # Each bit of a line of works that lies in the commune: where, the way
      # it goes, the land's height, metres of it and its kind.
      def each_line
        File.open(path("hedges.raw"), "rb") do |file|
          while (row = file.read(ROW * 4)&.unpack("e#{ROW}"))
            yield row if commune?((row[0] / Land::CELL).floor, (row[1] / Land::CELL).floor)
          end
        end
      end

      def hedge((x, y, east, south, ground, metres), dice)
        count = (metres / EVERY).round
        count.times do |k|
          along = (((k + 0.5) / count) - 0.5) * metres
          yield plant(x + (east * along) + dice.rand(-0.6..0.6), y + (south * along) + dice.rand(-0.6..0.6), ground, dice.rand(3).zero? ? TREE : SHRUB, dice)
        end
      end

      # A plant so many metres east and south of the land's corner.
      def plant(x, y, ground, size, dice)
        Maquette::Trees::Tree.new(@land.frame.west + x, @land.frame.north - y, ground, dice.rand(size[:height]), dice.rand(size[:radius]), size.fetch(:greens, GREENS).sample(random: dice), false)
      end
  end
end

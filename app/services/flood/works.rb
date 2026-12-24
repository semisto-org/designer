module Flood
  # The same commune, planted: hedges on banks along the contour lines of its
  # farmland and small ponds in its dry valleys, placed by one rule on the
  # whole of it (native/flood/works.c). A hypothesis to talk about, not a
  # plan: where each could really go is seen on site, with who farms there.
  #
  # Region setting `flood.works`: `on`, the two classes of farmland;
  # `clear_of`, the classes the works stay away from; `hedge_as`,
  # whose ground a hedge's becomes; `hedge_fall_m`, the height between two
  # hedges; `hedge_m3_per_m`, what a metre of bank and trench keeps;
  # `pond_every_ha` and `pond_m3_per_ha`, a pond's land and what it keeps of
  # each hectare.
  class Works
    # The hedges as they stand once grown: a plant every few metres, one in
    # three a tree. Heights in metres, at the year the maquette shows.
    EVERY = 4.0
    TREE = { height: 9.0..13.0, radius: 2.6..3.6 }.freeze
    SHRUB = { height: 3.0..4.5, radius: 1.7..2.3 }.freeze
    GREENS = [ [ 78, 104, 52 ], [ 92, 116, 58 ], [ 70, 96, 50 ], [ 104, 122, 66 ], [ 84, 108, 62 ] ].freeze
    ROW = 6

    def initialize(land, settings, directory)
      @land = land
      @settings = settings
      @directory = directory
    end

    # Places them, once channels.c has laid the streams; what it made of the commune.
    def lay(engine, outline)
      File.binwrite(path("inside.raw"), (@land.mask("inside", outline) > 0).ifthenelse(1, 0).cast(:uchar).write_to_memory)
      File.open(path("params.txt"), "a") { |file| parameters.each { |name, value| file.puts "#{name} #{value}" } }
      engine.run("works") { |said| @made = said }
      @made
    end

    # The cells that are ponds: water there is not a flood.
    def ponds = Vips::Image.new_from_memory(File.binread(path("works.raw")), @land.cols, @land.rows, 1, :uchar) == 2

    # The plants of each tile, as the maquette's trees are written.
    def each_tile
      tiles = Hash.new { |hash, key| hash[key] = [] }
      dice = Random.new(1)
      File.open(path("hedges.raw"), "rb") do |file|
        while (row = file.read(ROW * 4))
          plants(row.unpack("e#{ROW}"), dice) { |plant| tiles[Maquette::TileFiles.locate(@land.frame.world(plant.x, plant.y))] << plant }
        end
      end
      tiles.each { |tile, list| yield "#{Maquette::TileFiles::ZOOM}/#{tile.join("/")}", ActiveSupport::Gzip.compress(Maquette::TileFiles.trees(list, tile, @land.frame)) }
    end

    private
      def path(name) = File.join(@directory, name)

      def parameters
        works = @settings.works
        farm = works.fetch("on").map { |key| @settings.cover_named(key).index }
        hard = works.fetch("clear_of").sum { |key| 1 << @settings.cover_named(key).index }
        {
          farm_a: farm.first, farm_b: farm.last, hard:, house_class: @settings.cover_named(works.fetch("houses")).index, wood_class: @settings.cover_named(works.fetch("hedge_as")).index,
          hedge_fall: works.fetch("hedge_fall_m"), hedge_m3: works.fetch("hedge_m3_per_m"), pond_ha: works.fetch("pond_every_ha"), pond_m3: works.fetch("pond_m3_per_ha")
        }
      end

      def plants((x, y, east, south, ground, metres), dice)
        count = (metres / EVERY).round
        count.times do |k|
          along = (((k + 0.5) / count) - 0.5) * metres
          kind = dice.rand(3).zero? ? TREE : SHRUB
          yield Maquette::Trees::Tree.new(@land.frame.west + x + (east * along) + dice.rand(-0.6..0.6), @land.frame.north - y - (south * along) + dice.rand(-0.6..0.6), ground,
                                          dice.rand(kind[:height]), dice.rand(kind[:radius]), GREENS.sample(random: dice), false)
        end
      end
  end
end

module Flood
  # The same commune, planted: hedges on banks along the contour lines of its
  # farmland and small ponds in its dry valleys, placed by one rule on the
  # whole of it (native/flood/works.c). Regenerated: its fields and meadows
  # get living soils too, the farmland low beside a brook becomes a wet wood
  # with dead wood left in the brook. The neighbours too (`around`): the same
  # on all the land the survey covers, for the water does not stop at a border.
  # A hypothesis to talk about, not a plan: where each could really go is
  # seen on site, with who farms there.
  #
  # Region setting `flood.works`: `on`, the two classes of farmland;
  # `clear_of`, the classes the works stay away from; `hedge_as`,
  # whose ground a hedge's becomes; `hedge_fall_m`, the height between two
  # hedges; `hedge_m3_per_m`, what a metre of bank and trench keeps;
  # `pond_every_ha` and `pond_m3_per_ha`, a pond's land and what it keeps of
  # each hectare. `flood.regenerated` changes any of them and adds `soils`, how many
  # times more living soils drink (`rate`) and can hold (`storage`); `banks`,
  # the wet woods: no more than `rise_m` above a brook and `reach_m` from it, a
  # brook being no wider than `brook_width_m`, and how much the wood and the
  # brook slow the water (`roughness`, `brook_roughness`, Manning).
  class Works
    # The hedges as they stand once grown: a plant every few metres, one in
    # three a tree. Heights in metres, at the year the maquette shows.
    EVERY = 4.0
    TREE = { height: 9.0..13.0, radius: 2.6..3.6 }.freeze
    SHRUB = { height: 3.0..4.5, radius: 2.1..2.7 }.freeze
    GREENS = [ [ 50, 80, 46 ], [ 60, 88, 50 ], [ 46, 74, 46 ], [ 68, 92, 54 ], [ 54, 82, 52 ] ].freeze
    ROW = 6
    # The alders, willows and poplars of a wet wood; plants in each cell of it.
    ALDER = { height: 8.0..16.0, radius: 2.4..3.8 }.freeze
    IN_A_WOOD = 2
    POND, WOOD = 2, 3

    # `values`: the works' settings; `free`: the share of the soils' room
    # still free as the storm begins.
    def initialize(land, settings, values, directory, free: 1)
      @land = land
      @settings = settings
      @values = values
      @directory = directory
      @free = free
    end

    # Places them, once channels.c has laid the streams; what it made of the commune.
    def lay(engine, outline)
      @commune = @land.mask("inside", outline) > 0
      File.binwrite(path("inside.raw"), (@values["around"] ? @commune | 255 : @commune).ifthenelse(1, 0).cast(:uchar).write_to_memory)
      File.write(path("classes.txt"), grounds.map { |ground| "#{ground.join(" ")}\n" }.join, mode: "a")
      File.open(path("params.txt"), "a") { |file| parameters.each { |name, value| file.puts "#{name} #{value}" } }
      engine.run("works") { |said| @made = said }
      @made = { **@made, "soils" => @values["soils"], "around_km2" => (surveyed_km2 if @values["around"]) }.compact
    end

    # The cells that are ponds: water there is not a flood.
    def ponds = kinds == POND

    # The wet woods with their brooks: water spreads there on purpose.
    def woods = kinds >= WOOD

    # The plants of each tile, as the maquette's trees are written: those of
    # the commune, where the maquette stands.
    def each_tile
      tiles = Hash.new { |hash, key| hash[key] = [] }
      dice = Random.new(1)
      File.open(path("hedges.raw"), "rb") do |file|
        while (row = file.read(ROW * 4)&.unpack("e#{ROW}"))
          next unless commune?((row[0] / Land::CELL).floor, (row[1] / Land::CELL).floor)

          plants(row, dice) { |plant| tiles[Maquette::TileFiles.locate(@land.frame.world(plant.x, plant.y))] << plant }
        end
      end
      alders(dice) { |plant| tiles[Maquette::TileFiles.locate(@land.frame.world(plant.x, plant.y))] << plant }
      tiles.each { |tile, list| yield "#{Maquette::TileFiles::ZOOM}/#{tile.join("/")}", ActiveSupport::Gzip.compress(Maquette::TileFiles.trees(list, tile, @land.frame)) }
    end

    private
      def path(name) = File.join(@directory, name)

      def kinds = Vips::Image.new_from_memory(File.binread(path("works.raw")), @land.cols, @land.rows, 1, :uchar)

      def commune?(col, row)
        @cells ||= @commune.write_to_memory
        col.between?(0, @land.cols - 1) && row.between?(0, @land.rows - 1) && @cells.getbyte((row * @land.cols) + col).positive?
      end

      def surveyed_km2 = ((Vips::Image.new_from_memory(File.binread(path("ground.raw")), @land.cols, @land.rows, 1, :float) > 0).avg / 255 * @land.cols * @land.rows * (Land::CELL**2) / 1e6).round

      # The farmland, field then meadow.
      def farm = @values.fetch("on").map { |key| @settings.cover_named(key) }
      # The classes the works add to the region's own: living soils under
      # each farmland, then the wet wood.
      def living = (@settings.covers.size...@settings.covers.size + farm.size).to_a
      def wet_wood = @settings.covers.size + farm.size

      # A line of classes.txt for each (storm.c): what it drinks, holds, its
      # roughness and what it lets down once full.
      def grounds
        soils, banks = @values.values_at("soils", "banks")
        lines = []
        lines += farm.zip(living).map { |cover, index| [ index, cover.rate * soils["rate"], cover.storage * soils["storage"] * @free, cover.roughness, @settings.percolation * soils["rate"] ] } if soils
        # Its ground is wet: it drinks no more than the meadow it was.
        lines << [ wet_wood, farm.last.rate, farm.last.storage * @free, banks.fetch("roughness"), @settings.percolation ] if banks
        lines
      end

      def parameters
        works = @values
        hard = works.fetch("clear_of").sum { |key| 1 << @settings.cover_named(key).index }
        {
          farm_a: farm.first.index, farm_b: farm.last.index, hard:, house_class: @settings.cover_named(works.fetch("houses")).index, wood_class: @settings.cover_named(works.fetch("hedge_as")).index,
          hedge_fall: works.fetch("hedge_fall_m"), hedge_m3: works.fetch("hedge_m3_per_m"), pond_ha: works.fetch("pond_every_ha"), pond_m3: works.fetch("pond_m3_per_ha"),
          **(works["soils"] ? { living_a: living.first, living_b: living.last } : {}), **banks
        }
      end

      def banks
        return {} unless (banks = @values["banks"])

        { bank_class: wet_wood, bank_rise: banks.fetch("rise_m"), bank_reach: banks.fetch("reach_m"), brook_width: banks.fetch("brook_width_m"), brook_roughness: banks.fetch("brook_roughness") }
      end

      # The trees of the wet woods, anywhere in their cells.
      def alders(dice)
        ground = nil
        File.binread(path("works.raw")).each_byte.with_index do |kind, i|
          next unless kind == WOOD && commune?(i % @land.cols, i / @land.cols)

          ground ||= File.binread(path("ground.raw"))
          IN_A_WOOD.times do
            x, y = [ i % @land.cols, i / @land.cols ].map { |at| (at + dice.rand) * Land::CELL }
            yield Maquette::Trees::Tree.new(@land.frame.west + x, @land.frame.north - y, ground.unpack1("e", offset: i * 4), dice.rand(ALDER[:height]), dice.rand(ALDER[:radius]), GREENS.sample(random: dice), false)
          end
        end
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

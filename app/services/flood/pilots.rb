module Flood
  # Where a first team could start: the small valleys of a commune, one to
  # three square kilometres each, where what is done shows in what comes out,
  # and all who farm there fit around one table (native/flood/pilots.c cuts the land).
  # Each is replayed alone with the works of the plan and without: the
  # storm of the plan, then a summer one on drier soils. They come in the order of
  # what changes for the houses (#rank), and that order is a suggestion: who farms there, who
  # owns the land and what people saw there are not known here.
  #
  # Region setting `flood.regenerated.pilots`:
  #   km2     the smallest and the largest valley
  #   inside  the least share of it in the commune
  #   foreign  the most water it may get from outside the survey, for one of its own
  #   rise_m, up_m  it ends this much above the larger stream it meets, no farther up than that
  #   summer  the other storm: `mm` in one hour, the share of the soils' room that is
  #           `free` and of the works' (`free_works`), the `hours` it is followed for
  class Pilots
    Valley = Data.define(:number, :cell, :km2, :inside, :east, :south)
    # The land as it was, kept aside before the works change it.
    BEFORE = %w[ground.raw bed.raw width.raw pipe.raw cover.raw params.txt classes.txt].freeze
    # What the storm of a piece reads and the works do not change.
    SAME = %w[upstream.raw below.raw canal.raw links.raw rain.txt].freeze
    # What the map's sheets and the change between two of them read (sheets.c, change.c).
    SHOWN = %w[ground.raw bed.raw upstream.raw below.raw canal.raw cover.raw inside.raw works.raw basins.raw walls.txt places.txt params.txt].freeze
    STATES = %i[before after].freeze
    # The storm the plan is replayed with, and the summer one.
    STORMS = %i[same summer].freeze

    def initialize(land, settings, values, directory, storm:)
      @land = land
      @settings = settings
      @values = values
      @directory = directory
      @storm = storm
    end

    attr_reader :valleys

    # Before the works are placed: the valleys, and the land as it is.
    def find(engine, commune)
      File.binwrite(path("commune.raw"), commune.ifthenelse(1, 0).cast(:uchar).write_to_memory)
      least, most = @values.fetch("km2")
      File.open(path("params.txt"), "a") { |file| file.puts "pilot_least #{least}", "pilot_most #{most}", "pilot_inside #{@values.fetch("inside")}", "pilot_rise #{@values.fetch("rise_m")}", "pilot_up #{@values.fetch("up_m")}", "pilot_foreign #{@values.fetch("foreign")}" }
      engine.run("pilots")
      @valleys = File.readlines(path("pilots.txt")).map.with_index(1) { |line, number| line.split.then { |cell, *figures| Valley.new(number, cell.to_i, *figures.map(&:to_f)) } }
      FileUtils.mkdir_p(path("before"))
      BEFORE.each { |name| FileUtils.cp(path(name), path("before/#{name}")) }
      SAME.each { |name| File.symlink(path(name), path("before/#{name}")) }
    end

    # Once they are: both storms on each valley. Yields the share done.
    def replay
      jobs, done = Queue.new, Queue.new
      @valleys.product(STATES, STORMS).each { |job| jobs << job }
      total, @peaks, @levels = jobs.size, {}, {}
      jobs.close
      threads = Array.new(Engine::THREADS) do
        Thread.new do
          while (job = jobs.pop)
            done << [ job, *rain_on(*job) ]
          end
        rescue StandardError => e
          done << e
        end
      end
      total.times do |k|
        found = done.pop
        raise found if found.is_a?(StandardError)

        job, peak, levels = found
        @peaks[job] = peak
        @levels[job] = levels
        yield (k + 1).fdiv(total) if block_given?
      end
    ensure
      jobs&.clear
      threads&.each(&:join)
    end

    # A valley's cells as a mask: 255, else 0.
    def mask(valley) = numbers == valley.number

    # What is told of them, the first one first. `change`: what the works change to the storm of the plan (Change), nil where
    # it is not known; `works`: the plan (Plan).
    def figures(change, works)
      houses = { same: change&.houses, summer: summer_change(works).houses }
      # Its middle, and where its water leaves.
      ends = @valleys.flat_map { |valley| [ works.middle_cell(cells_of.fetch(valley.number)), valley.cell ] }
      places = Places.transform(ends.map { |cell| @land.centre(cell) }, @land.frame.srid, 4326).map { |place| place.map { |angle| angle.round(5) } }
      valleys = @valleys.zip(places.each_slice(2)).map do |valley, ((lng, lat), outlet)|
        cells = cells_of.fetch(valley.number)
        {
          "valley" => valley.number, "lng" => lng, "lat" => lat, "outlet" => outlet, "km2" => valley.km2.round(1), "inside" => valley.inside.round(2), **works.called(cells, valley.cell),
          "farm_ha" => (cells.count { |cell| farmed?(cell) } * Land::CELL * Land::CELL / 1e4).round, "fields" => works.fields_in(cells),
          "works" => works.made_in(cells), "storm" => effect(valley, :same, houses[:same]), "summer" => effect(valley, :summer, houses[:summer])
        }
      end
      { "summer_mm" => summer.fetch("mm"), "valleys" => valleys.sort_by { |valley| rank(valley) } }
    end

    private
      def path(name) = File.join(@directory, name)
      def numbers = @numbers ||= Vips::Image.new_from_memory(File.binread(path("pilots.raw")), @land.cols, @land.rows, 1, :ushort)

      # The cells of each valley, by its number.
      def cells_of = @cells_of ||= numbers.write_to_memory.unpack("S<*").each_with_index.group_by(&:first).except(0).transform_values { |pairs| pairs.map(&:last) }

      # Fields and meadows, as the land was.
      def farmed?(cell)
        @cover ||= File.binread(path("before/cover.raw"))
        @farm ||= @settings.works("regenerated").fetch("on").map { |key| @settings.cover_named(key).index }
        @farm.include?(@cover.getbyte(cell))
      end

      # One storm on one valley: its highest flow and, for the summer storm, how high the water stood, and where.
      def rain_on(valley, state, storm)
        from, folder = (state == :before ? path("before") : @directory), path("piece-#{valley.number}-#{state}-#{storm}")
        piece = Piece.new(@land, mask(valley), from:, to: folder)
        classes = File.read(File.join(from, "classes.txt"))
        outlet = [ valley.cell, valley.km2, valley.east, valley.south ]
        storm == :summer ? piece.write(outlet, classes: drier(classes), rain: shower, hours: summer.fetch("hours"), hold_free: summer.fetch("free_works")) : piece.write(outlet, classes:)
        [ piece.run, ([ piece.left, piece.top, piece.highest ] if storm == :summer) ]
      ensure
        FileUtils.rm_rf(folder) if folder
      end

      # What the works change to a storm there: the share they take off its highest flow, the houses
      # the water comes to without them and with them, and where it stands lower or higher.
      def effect(valley, storm, houses)
        before, after = STATES.map { |state| @peaks.fetch([ valley, state, storm ]) }
        own = houses&.select { |house| of_house(house) == valley.number }
        { "less_peak" => ((1 - (after / before)).round(2) if before.positive?), **(own ? Change.count(own) : {}) }.compact
      end

      # The first: where most houses would escape the water of the summer storm, the one a small valley fears, those either
      # storm would stand higher at taken off; then where it stands lower at most; then where the highest flow loses most.
      def rank(valley)
        storm, summer = valley.values_at("storm", "summer").map { |effect| Hash.new(0).merge(effect) }
        higher, lower = %w[houses_higher houses_lower].map { |figure| storm[figure] + summer[figure] }
        [ summer["houses_with"] - summer["houses"] + higher, -lower, -summer["less_peak"] ]
      end

      # The number of the valley a house stands in.
      def of_house(house)
        @number_bytes ||= numbers.write_to_memory
        cell = @land.cell_at(house[:x], house[:y])
        @number_bytes.unpack1("S<", offset: cell * 2) if cell
      end

      # The summer storm of all the valleys put back on the land, with the works against without.
      def summer_change(works)
        before, after = STATES.map { |state| path("summer-#{state}").tap { |folder| lay(folder, state) } }
        sheets = Sheets.new(@land, after)
        highest = [ before, after ].map { |folder| Engine.new(folder).run("sheets").then { File.binread(File.join(folder, "sheets.raw"), sheets.pixels * Sheets::PIXEL, sheets.pixels * Sheets::PIXEL) } }.first
        works.change(sheets, highest, directory: after).tap { |change| change.run(Engine.new(after)) }
      end

      # A folder with the highest water of each valley as its only hour.
      def lay(folder, state)
        FileUtils.mkdir_p(folder)
        from = state == :before ? path("before") : @directory
        SHOWN.each do |name|
          source = [ from, @directory ].map { |place| File.join(place, name) }.find { |file| File.exist?(file) } or next
          name == "params.txt" ? File.write(File.join(folder, name), "#{File.read(source)}hours 1\n") : File.symlink(source, File.join(folder, name))
        end
        black = Vips::Image.black(@land.cols, @land.rows).cast(:ushort)
        all = @valleys.map { |valley| @levels.fetch([ valley, state, :summer ]).then { |left, top, levels| levels.embed(left, top, @land.cols, @land.rows) } }.reduce(black) { |sum, levels| (sum + levels).cast(:ushort).copy_memory }
        File.binwrite(File.join(folder, "levels.raw"), all.write_to_memory)
      end

      def summer = @values.fetch("summer")
      def shower = "1 #{summer.fetch("hours")}\n0 0 #{summer.fetch("mm")}#{" 0" * (summer.fetch("hours") - 1)}\n"

      # The same grounds, with as much room as that storm finds.
      def drier(classes)
        more = summer.fetch("free").fdiv(@settings.free_share(@storm))
        classes.lines.map { |line| line.split.then { |number, rate, storage, *rest| "#{[ number, rate, storage.to_f * more, *rest ].join(" ")}\n" } }.join
      end
  end
end

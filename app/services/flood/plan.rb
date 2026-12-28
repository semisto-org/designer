module Flood
  # What a team that brings landscapes back to life would do with a commune
  # asked three things at once: fewer floods, more wild life, food for long.
  # Each work goes where the land asks for it (native/flood/plan.c says in
  # what order): dry basins above the houses that lie low, the wet valleys
  # given back to their brooks, hedges at the foot of the real fields, woods
  # joined together, orchards and forest gardens around the villages, trees and
  # soft fruit in rows on the fields whose rain counts most for the houses below. The
  # soils live again on all the farmland. With `around`, the same on all
  # the land the survey covers: the water does not stop at a border.
  #
  # Region setting `flood.regenerated` adds to those of the works:
  #   soils     how many times more living soils drink (`rate`) and can hold
  #             (`storage`)
  #   maps      the official maps it reads, each a layer (Providers::MapShapes):
  #             `fields` with their `meadow`, the soils of the `valleys`, the
  #             `wet` ones, the hedges that stand (`standing`). Where one is missing, it does
  #             without: no field, no orchard. `names`: what people call the places (Names)
  #   valleys   the banks given back: farmland on their wet soils no more
  #             than `rise_m` above a brook and `reach_m` from it, `least_m`
  #             beside any; a brook is no wider than `brook_width_m`; its bed comes up by
  #             `brook_up` of its depth; `roughness`, `brook_roughness` (Manning)
  #   placing   the other figures plan.c places the works by, under its names
  #   woods, paved  classes of cover: those that are woods, those the rain runs off
  #   alleys    how the fields planted in rows are laid out (Rows)
  #   food      by kind of field, `kg_ha` a year once grown and `kg_person`, what one person should eat a year
  #             (and the kind of field, where it gives more than one food);
  #             `food_sources` says who found out
  class Plan < Works
    include Drawing

    PROGRAM = "plan".freeze
    KINDS = { town: 0, hedge: 1, pond: 2, wet: 3, brook: 4, dam: 5, row: 6, way: 7, link: 8, edge: 9, orchard: 10, forest: 11, garden: 12, alley: 13 }.freeze
    # Added to the number of a basin on the cells of its dam.
    DAM = 32_768

    # The areas of a small valley's works, as plan.c names those of the whole plan.
    HECTARES = { "bank_ha" => :wet, "way_ha" => :way, "alley_ha" => :alley, "forest_ha" => :forest, "orchard_ha" => :orchard, "garden_ha" => :garden, "link_ha" => :link, "edge_ha" => :edge }.freeze
    # A valley takes the name of a stream that runs this far in it (m).
    RUNS = 200

    # A smaller building can be moved (m²).
    SHED = 25

    # What stands in each cell of 10 m: how many of what (0.5: one in every two cells, 50 a hectare:
    # a meadow with a hundred trees loses its CAP aid). Heights in metres, once grown.
    ALDERS = [ [ 44, 78, 58 ], [ 52, 86, 60 ], [ 64, 92, 62 ], [ 78, 104, 72 ] ].freeze
    FRUITS = [ [ 74, 102, 52 ], [ 84, 108, 56 ], [ 66, 96, 50 ], [ 92, 112, 62 ] ].freeze
    NUTS = [ [ 66, 92, 42 ], [ 78, 98, 48 ], [ 58, 86, 44 ], [ 86, 100, 46 ] ].freeze
    STANDS = {
      wet: [ [ 0.5, { height: 8.0..16.0, radius: 2.4..3.8, greens: ALDERS } ], [ 1, { height: 2.0..5.0, radius: 1.4..2.4, greens: ALDERS } ] ],
      link: [ [ 1, { height: 12.0..18.0, radius: 3.2..4.6 } ], [ 2, SHRUB ] ],
      edge: [ [ 3, { height: 1.6..5.0, radius: 1.3..2.4 } ] ],
      forest: [ [ 1, { height: 9.0..16.0, radius: 3.2..4.6, greens: NUTS } ], [ 1, { height: 4.0..7.0, radius: 2.0..3.0, greens: FRUITS } ], [ 2, { height: 1.4..3.0, radius: 0.9..1.6, greens: NUTS } ] ],
      garden: [ [ 1, { height: 0.8..1.6, radius: 0.7..1.2, greens: FRUITS } ] ]
    }.freeze
    # A standard tree every 10 m, in lines; along a row, a tall one every 8 m.
    STANDARD = { height: 5.5..8.0, radius: 2.8..3.8, greens: FRUITS }.freeze
    TALL = { height: 13.0..19.0, radius: 3.0..4.4 }.freeze
    TALL_EVERY = 8.0
    # What stands in the rows of a field (Rows), by kind.
    IN_ROWS = {
      "nut" => { height: 11.0..16.0, radius: 3.8..5.0, greens: NUTS }, "alder" => { height: 8.0..12.0, radius: 1.6..2.4, greens: ALDERS },
      "hazel" => { height: 3.0..5.0, radius: 1.4..2.0, greens: NUTS }, "fruit" => { height: 3.5..5.5, radius: 1.5..2.1, greens: FRUITS },
      "berry" => { height: 1.1..1.6, radius: 0.6..0.9, greens: FRUITS }
    }.freeze

    def lay(engine, outline)
      made = super
      made.merge("soils" => @values["soils"], "around_km2" => (surveyed_km2 if @values["around"]), "food" => food(made), "food_sources" => @values["food_sources"], "visits" => visits).compact
    end

    # Each holds water back where it stands; but only the wet valleys and the
    # basins are there to be flooded.
    def takes_in = KINDS.values_at(:hedge, :pond, :wet, :brook, :dam, :row, :way)
    def welcome = (kinds == KINDS[:wet]) | (kinds == KINDS[:brook]) | (basins > 0)

    # How much of each work stands on some cells, under the names of the whole plan's.
    def made_in(cells)
      among = cells.to_set
      own = { basins: "basins.txt", ponds: "ponds.txt" }.transform_values { |list| rows(list).select { |work| among.include?(work.first.to_i) } }
      found = cells.map { |cell| kind_byte(cell) }.tally
      metres = Hash.new(0)
      each_line { |x, y, _, _, _, long, kind| metres[KINDS.key(kind.to_i)] += long if among.include?(((y / Land::CELL).floor * @land.cols) + (x / Land::CELL).floor) }
      {
        "basins" => own[:basins].size, "basin_m3" => own[:basins].sum { |basin| basin[2] }.round(-2), "ponds" => own[:ponds].size, "pond_m3" => own[:ponds].sum { |pond| pond[2] }.round(-2),
        "hedge_m" => metres[:hedge].round(-1), "row_m" => metres[:row].round(-1),
        **HECTARES.transform_values { |kind| (found.fetch(KINDS[kind], 0) * Land::CELL * Land::CELL / 1e4).round(1) }
      }
    end

    # How many fields have at least half a hectare on some cells.
    def fields_in(cells)
      @field_bytes ||= File.binread(path("fields.raw"))
      cells.map { |cell| @field_bytes.unpack1("l<", offset: cell * 4) }.tally.count { |field, count| field.positive? && count * Land::CELL * Land::CELL >= 5_000 }
    end

    # What people call a valley: the stream that runs in it farthest, and the place nearest to where its water leaves.
    def called(cells, outlet)
      among = cells.to_set
      inside = ->(point) { cell_of(*point).then { |column, row| among.include?((row * @land.cols) + column) } }
      stream, long = streams.group_by(&:first).except(nil).transform_values { |lines| lines.sum { |_, points| steps(points).count(&inside) * STEP } }.max_by(&:last)
      { "stream" => (stream if long.to_i >= RUNS), "place" => names.place(*centre(outlet), &inside) || names.place(*centre(outlet)) }.compact
    end

    # A line of classes.txt for each ground the plan adds (Flood::Build
    # writes the region's own): living soils under each farmland, a wet
    # valley, the strip of a hedge, half wood and half meadow, a planted wood.
    def grounds
      soils, valleys = @values.values_at("soils", "valleys")
      # They drink faster; what they let down below was never measured, so it stays the field's.
      living = farm.map { |cover| [ cover.rate * soils["rate"], cover.storage * soils["storage"] * @free, cover.roughness, cover.deep ] }
      strip = living.last.zip(grove).map { |pair| pair.sum / 2.0 }
      # The ground of a valley is wet: it drinks no more than the meadow it was.
      [ *living, [ farm.last.rate, farm.last.storage * @free, valleys.fetch("roughness"), farm.last.deep ], strip, grove ].each_with_index.map { |ground, k| [ first_ground + k, *ground ] }
    end

    private
      def prepare
        write_grounds
        write_cells("inside.raw", @values["around"] ? @commune | 255 : @commune)
        maps = @values.fetch("maps")
        @fields = shapes(maps["fields"])
        numbers = @land.numbers("fields", @fields.map(&:rings))
        File.binwrite(path("fields.raw"), numbers.cast(:int).write_to_memory)
        write_cells("arable.raw", @land.mask("arable", @fields.reject { |field| field.kind == maps.dig("fields", "meadow") }.map(&:rings)))
        valleys, wet = %w[valleys wet].map { |map| @land.mask(map, shapes(maps[map]).map(&:rings)) > 0 }
        File.binwrite(path("soils.raw"), (valleys.ifthenelse(1, 0) + wet.ifthenelse(2, 0)).cast(:uchar).write_to_memory)
        hedges = maps["standing"] ? Providers::MapShapes.new(maps["standing"]).lines(@land.box, srid: @land.frame.srid, fields: []).map(&:last).select { |line| line.size > 1 } : []
        write_cells("standing.raw", @land.mask_lines("standing", hedges))
        write_cells("homes.raw", @land.mask("homes", @land.buildings.select { |building| @land.area(building) >= SHED }.map(&:rings), touched: true))
        write_doors
      end

      # How many houses to protect have their middle in each cell: those the storm
      # came to, once it was worked out on the land as it was; else all of them.
      def write_doors
        doors = "\0".b * (@land.cols * @land.rows)
        known = @doors&.touched
        (known || @land.houses).each do |house|
          cell = @land.cell_at(*house.rings.first.transpose.map { |values| values.minmax.sum / 2 })
          doors.setbyte(cell, [ doors.getbyte(cell) + 1, 255 ].min) if cell
        end
        File.binwrite(path("doors.raw"), doors)
      end

      def shapes(map) = map ? Providers::MapShapes.new(map).within(@land.box, srid: @land.frame.srid) : []

      def parameters
        valleys = @values.fetch("valleys")
        {
          **super, **(@doors ? { low_away: 150, low_rise: 3 } : {}), woods: bits(@values.fetch("woods")), paved: bits(@values.fetch("paved")),
          living_a: first_ground, living_b: first_ground + 1, wet_class: first_ground + 2, strip_class: first_ground + 3, wood_class: first_ground + 4,
          bank_rise: valleys.fetch("rise_m"), bank_reach: valleys.fetch("reach_m"), bank_least: valleys.fetch("least_m"),
          brook_width: valleys.fetch("brook_width_m"), brook_up: valleys.fetch("brook_up"), brook_roughness: valleys.fetch("brook_roughness"),
          **@values.fetch("placing")
        }
      end

      def surveyed_km2 = ((raster("ground.raw", :float) > 0).avg / 255 * @land.cols * @land.rows * (Land::CELL**2) / 1e6).round

      # How many people each kind of field would feed, at what each should eat.
      def food(made)
        @values.fetch("food", {}).to_h { |kind, (kg_ha, kg_person, field)| [ kind, { "kg_ha" => kg_ha, "kg_person" => kg_person, "field" => field, "people" => (made.fetch("#{field || kind}_ha") * kg_ha / kg_person.to_f).round(-2) }.compact ] }
      end

      # --- The places to go and see ---

      # One of each kind, the basin that helps most houses first: where it is, and what plan.c says of it.
      def visits
        found = rows("visits.txt").to_h { |kind, cell, *figures| [ KINDS.key(kind.to_i), [ cell, *figures ] ] }
        best = rows("basins.txt").select { |basin| own?(basin.first) }.max_by { |basin| basin[6] }
        stops = [
          ([ "basin", best.first, basin_figures(best) ] if best),
          *{ wet: %w[ha], hedge: %w[drained_ha slope], alley: %w[ha slope away_m], orchard: %w[ha slope away_m], forest: %w[ha slope away_m], garden: %w[ha slope away_m], link: %w[ha], town: %w[ha m3] }.filter_map do |kind, names|
            cell, *figures = found[kind]
            [ kind.to_s, cell, names.zip(figures).to_h ] if cell && own?(cell)
          end
        ].compact
        Places.transform(stops.map { |_, cell, _| centre(cell) }, @land.frame.srid, 4326).zip(stops).map do |(lng, lat), (kind, cell, figures)|
          { "kind" => kind, "lng" => lng.round(5), "lat" => lat.round(5), **figures, **(kind == "town" ? {} : names.at(*centre(cell)).stringify_keys) }
        end
      end

      def basin_figures((cell, km2, volume, high, long, hectares, _helped, _earth, _wide, _tall, houses))
        { "km2" => km2.round(1), "m3" => volume.round(-2), "high_m" => high, "long_m" => (crest_of.dig(cell, :long) || long).round(-1), "ha" => hectares.round(1), "houses" => houses.to_i }
      end

      # By the cell of its basin, the line along each dam (metres), the land under it, its top, and how long it is.
      def crest_of
        @crest_of ||= begin
          at = rows("basins.txt").map(&:first)
          rows("walls.txt").group_by(&:first).filter_map do |number, cells|
            line = Crest.new(cells.to_h { |_, cell, ground, _| [ [ cell.to_i % @land.cols, cell.to_i / @land.cols ], ground ] }).line
            next if line.size < 2

            points = line.map { |column, row, _| @land.centre((row * @land.cols) + column) }
            [ at.fetch(number.to_i - 1), { points:, grounds: line.map { |_, _, ground| ground.round(1) }, top: cells.first.last.round(1), long: points.each_cons(2).sum { |a, b| Math.hypot(b[0] - a[0], b[1] - a[1]) } + Land::CELL } ]
          end.to_h
        end
      end

      def rows(name) = File.readlines(path(name)).map { |line| line.split.map(&:to_f) }
      def own?(cell) = commune?(cell.to_i % @land.cols, cell.to_i / @land.cols)
      def centre(cell) = @land.centre(cell.to_i)

      # --- What each cell holds, and what it is called ---

      def basins = @basins ||= raster("basins.raw", :ushort)
      def work_bytes = @work_bytes ||= File.binread(path("works.raw"))
      def ground_bytes = @ground_bytes ||= File.binread(path("ground.raw"))
      def kind_byte(cell) = work_bytes.getbyte(cell)
      def kind_at(column, row) = kind_byte((row * @land.cols) + column)
      def cell_of(x, y) = [ ((x - @land.frame.west) / Land::CELL).floor, ((@land.frame.north - y) / Land::CELL).floor ]
      # Each stream of the land that is not underground: its name, if it has one, and its points.
      def streams = @streams ||= JSON.parse(File.read(path("streams.json")))
      def names = @names ||= Names.new(@values.dig("maps", "names"), @land, streams)

      # Each plant of the commune's fields planted in rows.
      def own_rows
        @own_rows ||= rows("chosen.txt").select { |field| field[1].to_i == KINDS[:alley] }.flat_map do |number, _, _, _, _, east, south|
          rings = @fields.fetch(number.to_i - 1).rings
          next [] unless within?(rings.first)

          place = Hash.new(-1)
          Rows.new(rings, [ east, south ], @values.fetch("alleys")).each.filter_map do |kind, at, row|
            k = place[row] += 1
            column, line = cell_of(*at)
            { field: number, number: row, k:, kind:, at:, row: row_of(kind) } if commune?(column, line) && kind_at(column, line) == KINDS[:alley]
          end
        end
      end

      # The first kind of a row names it: the alders stand between the nut trees.
      def row_of(kind) = @values.dig("alleys", "rows").find { |_, _, *kinds| kinds.include?(kind) }[2]

      # --- What grows there, for the maquette ---

      def each_plant(dice, &)
        each_line { |line| line.last.to_i == KINDS[:row] ? tall(line, dice, &) : hedge(line, dice, &) }
        own_rows.each { |row| yield plant(row[:at][0] - @land.frame.west, @land.frame.north - row[:at][1], land_at(*cell_of(*row[:at])), IN_ROWS.fetch(row[:kind]), dice) }
        stands = KINDS.to_h { |kind, number| [ number, STANDS[kind] ] }
        work_bytes.each_byte.with_index do |kind, i|
          next unless (stands[kind] || kind == KINDS[:orchard]) && own?(i)

          column, row = [ i % @land.cols, i / @land.cols ]
          land = land_at(column, row)
          next yield(plant((column + 0.5) * Land::CELL, (row + 0.5) * Land::CELL, land, STANDARD, dice)) if kind == KINDS[:orchard]

          stands[kind].each do |count, size|
            (count + dice.rand).floor.times { yield plant((column + dice.rand) * Land::CELL, (row + dice.rand) * Land::CELL, land, size, dice) }
          end
        end
      end

      def land_at(column, row) = ground_bytes.unpack1("e", offset: ((row * @land.cols) + column) * 4)

      # The tall trees of a row, at one step all along: a bit of line that falls between two has none.
      def tall((x, y, east, south, ground, metres), dice)
        yield plant(x + (east * dice.rand(-1.0..1.0)), y + (south * dice.rand(-1.0..1.0)), ground, TALL, dice) if dice.rand < metres / TALL_EVERY
      end
  end
end

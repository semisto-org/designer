module Flood
  # What a team that brings landscapes back to life would do with a commune
  # asked three things at once: fewer floods, more wild life, food for long.
  # Each work goes where the land asks for it (native/flood/plan.c says in
  # what order): dry basins above the houses that lie low, the wet valleys
  # given back to their brooks, hedges at the foot of the real fields, woods
  # joined together, orchards and forest gardens around the villages. The
  # soils live again on all the farmland. With `around`, the same on all
  # the land the survey covers: the water does not stop at a border.
  #
  # Region setting `flood.regenerated` adds to those of the works:
  #   soils     how many times more living soils drink (`rate`) and can hold
  #             (`storage`)
  #   maps      the official maps it reads, each a layer (Providers::MapShapes):
  #             `fields` with their `meadow`, the soils of the `valleys`, the
  #             `wet` ones, the hedges that stand (`standing`). Where one is missing, it does
  #             without: no field, no orchard.
  #   valleys   the banks given back: farmland on their wet soils no more
  #             than `rise_m` above a brook and `reach_m` from it, `least_m`
  #             beside any; a brook is no wider than `brook_width_m`; its bed comes up by
  #             `brook_up` of its depth; `roughness`, `brook_roughness` (Manning)
  #   placing   the other figures plan.c places the works by, under its names
  #   woods, paved  classes of cover: those that are woods, those the rain runs off
  #   food      by kind of field, `kg_ha` a year once grown and `kg_person`, what one person should eat a year;
  #             `food_sources` says who found out
  class Plan < Works
    PROGRAM = "plan".freeze
    KINDS = { town: 0, hedge: 1, pond: 2, wet: 3, brook: 4, dam: 5, row: 6, way: 7, link: 8, edge: 9, orchard: 10, forest: 11, garden: 12 }.freeze
    AREAS = %i[wet way link edge].freeze
    FIELDS = %i[orchard forest garden].freeze
    # Added to the number of a basin on the cells of its dam.
    DAM = 32_768

    # What stands in each cell of 10 m: how many of what. Heights in metres, once grown.
    ALDERS = [ [ 44, 78, 58 ], [ 52, 86, 60 ], [ 64, 92, 62 ], [ 78, 104, 72 ] ].freeze
    FRUITS = [ [ 74, 102, 52 ], [ 84, 108, 56 ], [ 66, 96, 50 ], [ 92, 112, 62 ] ].freeze
    NUTS = [ [ 66, 92, 42 ], [ 78, 98, 48 ], [ 58, 86, 44 ], [ 86, 100, 46 ] ].freeze
    STANDS = {
      wet: [ [ 1, { height: 8.0..16.0, radius: 2.4..3.8, greens: ALDERS } ], [ 1, { height: 2.0..5.0, radius: 1.4..2.4, greens: ALDERS } ] ],
      link: [ [ 1, { height: 12.0..18.0, radius: 3.2..4.6 } ], [ 2, SHRUB ] ],
      edge: [ [ 3, { height: 1.6..5.0, radius: 1.3..2.4 } ] ],
      forest: [ [ 1, { height: 9.0..16.0, radius: 3.2..4.6, greens: NUTS } ], [ 1, { height: 4.0..7.0, radius: 2.0..3.0, greens: FRUITS } ], [ 2, { height: 1.4..3.0, radius: 0.9..1.6, greens: NUTS } ] ],
      garden: [ [ 1, { height: 0.8..1.6, radius: 0.7..1.2, greens: FRUITS } ] ]
    }.freeze
    # A standard tree every 10 m, in lines; along a row, a tall one every 8 m.
    STANDARD = { height: 5.5..8.0, radius: 2.8..3.8, greens: FRUITS }.freeze
    TALL = { height: 13.0..19.0, radius: 3.0..4.4 }.freeze
    TALL_EVERY = 8.0

    # The outline of a kind of work runs where its blurred mask crosses this (of 255).
    EDGE = 110

    def lay(engine, outline)
      made = super
      made.merge("soils" => @values["soils"], "around_km2" => (surveyed_km2 if @values["around"]), "food" => food(made), "food_sources" => @values["food_sources"], "visits" => visits).compact
    end

    # Where water is let in on purpose: the wet valleys, the basins.
    def welcome = (kinds == KINDS[:wet]) | (kinds == KINDS[:brook]) | (basins > 0)

    # What goes where, to draw and to ask about: GeoJSON in degrees. The
    # commune's own.
    def drawing
      { type: "FeatureCollection", features: [ wood, soils, *areas, *own_basins, *own_fields, *lines, *own_ponds ].compact }.to_json
    end

    # A line of classes.txt for each ground the plan adds (Flood::Build
    # writes the region's own): living soils under each farmland, a wet
    # valley, the strip of a hedge, half wood and half meadow.
    def grounds
      soils, valleys = @values.values_at("soils", "valleys")
      living = farm.map { |cover| [ cover.rate * soils["rate"], cover.storage * soils["storage"] * @free, cover.roughness, cover.deep * soils["rate"] ] }
      wood = @settings.cover_named(@values.fetch("hedge_as"))
      strip = living.last.zip([ wood.rate, wood.storage * @free, wood.roughness, wood.deep ]).map { |pair| pair.sum / 2.0 }
      # The ground of a valley is wet: it drinks no more than the meadow it was.
      [ *living, [ farm.last.rate, farm.last.storage * @free, valleys.fetch("roughness"), farm.last.deep ], strip ].each_with_index.map { |ground, k| [ first_ground + k, *ground ] }
    end

    private
      def first_ground = @settings.covers.size

      def prepare
        File.write(path("classes.txt"), grounds.map { |ground| "#{ground.join(" ")}\n" }.join, mode: "a")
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
      end

      def shapes(map) = map ? Providers::MapShapes.new(map).within(@land.box, srid: @land.frame.srid) : []

      def parameters
        valleys = @values.fetch("valleys")
        {
          **super, woods: bits(@values.fetch("woods")), paved: bits(@values.fetch("paved")),
          living_a: first_ground, living_b: first_ground + 1, wet_class: first_ground + 2, strip_class: first_ground + 3,
          bank_rise: valleys.fetch("rise_m"), bank_reach: valleys.fetch("reach_m"), bank_least: valleys.fetch("least_m"),
          brook_width: valleys.fetch("brook_width_m"), brook_up: valleys.fetch("brook_up"), brook_roughness: valleys.fetch("brook_roughness"),
          **@values.fetch("placing")
        }
      end

      def surveyed_km2 = ((raster("ground.raw", :float) > 0).avg / 255 * @land.cols * @land.rows * (Land::CELL**2) / 1e6).round

      # How many people each kind of field would feed, at what each should eat.
      def food(made)
        @values.fetch("food", {}).filter_map { |kind, (kg_ha, kg_person)| [ kind, { "kg_ha" => kg_ha, "kg_person" => kg_person, "people" => (made.fetch("#{kind}_ha") * kg_ha / kg_person.to_f).round(-2) } ] }.to_h
      end

      # --- The places to go and see ---

      # One of each kind, the basin that helps most houses first: where it is, and what plan.c says of it.
      def visits
        found = rows("visits.txt").to_h { |kind, cell, *figures| [ KINDS.key(kind.to_i), [ cell, *figures ] ] }
        best = rows("basins.txt").select { |basin| own?(basin.first) }.max_by { |basin| basin[6] }
        stops = [
          ([ "basin", best.first, basin_figures(best) ] if best),
          *{ wet: %w[ha], hedge: %w[drained_ha slope], orchard: %w[ha slope away_m], forest: %w[ha slope away_m], garden: %w[ha slope away_m], link: %w[ha], town: %w[ha m3] }.filter_map do |kind, names|
            cell, *figures = found[kind]
            [ kind.to_s, cell, names.zip(figures).to_h ] if cell && own?(cell)
          end
        ].compact
        Places.transform(stops.map { |_, cell, _| centre(cell) }, @land.frame.srid, 4326).zip(stops).map do |(lng, lat), (kind, _, figures)|
          { "kind" => kind, "lng" => lng.round(5), "lat" => lat.round(5), **figures }
        end
      end

      def basin_figures((_cell, km2, volume, high, long, hectares, houses))
        { "km2" => km2.round(1), "m3" => volume.round(-2), "high_m" => high, "long_m" => long.round, "ha" => hectares.round(1), "houses" => houses.round }
      end

      def rows(name) = File.readlines(path(name)).map { |line| line.split.map(&:to_f) }
      def own?(cell) = commune?(cell.to_i % @land.cols, cell.to_i / @land.cols)
      def centre(cell) = [ @land.frame.west + (((cell.to_i % @land.cols) + 0.5) * Land::CELL), @land.frame.north - (((cell.to_i / @land.cols) + 0.5) * Land::CELL) ]

      # --- What the map draws ---

      def basins = @basins ||= raster("basins.raw", :ushort)
      def feature(kind, geometry, figures = {}) = geometry && { type: "Feature", properties: { kind:, **figures }, geometry: }

      # The woods that stand today, which the plan joins together.
      def wood
        cover = raster("cover.raw", :uchar)
        now = @values.fetch("woods").map { |name| cover == @settings.cover_named(name).index }.reduce(:|)
        feature(:wood, outlines(now & (kinds == 0) & @commune, simplify: 6))
      end

      # The commune's fields that stay fields, all with living soils.
      def soils
        changed = rows("chosen.txt").to_set { |field| field.first.to_i }
        kept = @fields.each.with_index(1).reject { |field, number| changed.include?(number) || !within?(field.rings.first) }
        feature(:soils, degrees({ type: "MultiPolygon", coordinates: kept.map { |field, _| field.rings } }, simplify: 4)) if kept.any?
      end

      # Whether the middle of a ring is in the commune.
      def within?(ring)
        x, y = ring.transpose.map { |values| values.minmax.sum / 2 }
        commune?(((x - @land.frame.west) / Land::CELL).floor, ((@land.frame.north - y) / Land::CELL).floor)
      end

      def areas
        AREAS.map do |kind|
          here = kinds == KINDS[kind]
          # The brook runs through its valley.
          here |= kinds == KINDS[:brook] if kind == :wet
          feature(kind, outlines(here & @commune))
        end
      end

      def own_basins
        rows("basins.txt").each_with_index.select { |basin, _| own?(basin.first) }.flat_map do |basin, k|
          figures = basin_figures(basin)
          [ feature(:basin, outlines(basins == k + 1), figures), feature(:dam, outlines(basins == k + 1 + DAM), figures) ]
        end
      end

      def own_fields
        rows("chosen.txt").filter_map do |number, kind, hectares, slope, away|
          rings = @fields.fetch(number.to_i - 1).rings
          next unless within?(rings.first)

          feature(KINDS.key(kind.to_i), degrees({ type: "Polygon", coordinates: rings }), { ha: hectares.round(1), slope:, away_m: away.round(-1) })
        end
      end

      def lines
        bits = Hash.new { |hash, key| hash[key] = [] }
        each_line do |x, y, east, south, _ground, metres, kind|
          ends = [ -0.5, 0.5 ].map { |side| [ @land.frame.west + x + (east * side * metres), @land.frame.north - y - (south * side * metres) ].map { |v| v.round(1) } }
          bits[KINDS.key(kind.to_i)] << ends
        end
        bits.map { |kind, coordinates| feature(kind, degrees({ type: "MultiLineString", coordinates: })) }
      end

      def own_ponds
        own = rows("ponds.txt").select { |pond| own?(pond.first) }
        [ (feature(:pond, degrees({ type: "MultiPoint", coordinates: own.map { |pond| centre(pond.first) } })) if own.any?) ]
      end

      # The smooth outlines of a mask, from the land's metres to degrees; nil where it is empty.
      def outlines(mask, simplify: 2)
        left, top, width, height = mask.find_trim(threshold: 1, background: [ 0 ])
        return if width.zero?

        # Room for the outline to close.
        left, top = [ left, top ].map { |at| at - 4 }
        part = mask.embed(4, 4, @land.cols + 8, @land.rows + 8).crop(left + 4, top + 4, width + 8, height + 8).cast(:float).gaussblur(0.9)
        File.binwrite(path("part.raw"), part.write_to_memory)
        File.write(path("part.hdr"), <<~HEADER)
          ENVI
          samples = #{part.width}
          lines = #{part.height}
          bands = 1
          header offset = 0
          file type = ENVI Standard
          data type = 4
          interleave = bsq
          byte order = 0
          map info = {Arbitrary, 1, 1, #{@land.frame.west + (left * Land::CELL)}, #{@land.frame.north - (top * Land::CELL)}, #{Land::CELL}, #{Land::CELL}}
        HEADER
        FileUtils.rm_f(path("part.geojson"))
        Maquette::Gdal.run("gdal_contour", "-q", "-p", "-amin", "low", "-fl", EDGE, 1000, "-f", "GeoJSON", path("part.raw"), path("part.geojson"))
        inside = JSON.parse(File.read(path("part.geojson"))).fetch("features").select { |shape| shape.dig("properties", "low").to_f >= EDGE }
        degrees({ type: "MultiPolygon", coordinates: inside.flat_map { |shape| shape["geometry"]["coordinates"] } }, simplify:) if inside.any?
      end

      def degrees(geometry, simplify: 0)
        sql = Territory.sanitize_sql([ <<~SQL.squish, { geometry: geometry.to_json, srid: @land.frame.srid, simplify: } ])
          SELECT ST_AsGeoJSON(ST_Transform(ST_SimplifyPreserveTopology(ST_SetSRID(ST_GeomFromGeoJSON(:geometry), :srid), :simplify), 4326), 6)
        SQL
        JSON.parse(Territory.connection.select_value(sql))
      end

      # --- What grows there, for the maquette ---

      def each_plant(dice, &)
        each_line { |line| line.last.to_i == KINDS[:row] ? tall(line, dice, &) : hedge(line, dice, &) }
        ground = File.binread(path("ground.raw"))
        stands = KINDS.to_h { |kind, number| [ number, STANDS[kind] ] }
        File.binread(path("works.raw")).each_byte.with_index do |kind, i|
          next unless (stands[kind] || kind == KINDS[:orchard]) && own?(i)

          column, row = [ i % @land.cols, i / @land.cols ]
          land = ground.unpack1("e", offset: i * 4)
          next yield(plant((column + 0.5) * Land::CELL, (row + 0.5) * Land::CELL, land, STANDARD, dice)) if kind == KINDS[:orchard]

          stands[kind].each do |count, size|
            count.times { yield plant((column + dice.rand) * Land::CELL, (row + dice.rand) * Land::CELL, land, size, dice) }
          end
        end
      end

      # The tall trees of a row, at one step all along: a bit of line that falls between two has none.
      def tall((x, y, east, south, ground, metres), dice)
        yield plant(x + (east * dice.rand(-1.0..1.0)), y + (south * dice.rand(-1.0..1.0)), ground, TALL, dice) if dice.rand < metres / TALL_EVERY
      end
  end
end

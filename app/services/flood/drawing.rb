module Flood
  # What the map draws of a plan (Flood::Plan), as GeoJSON in degrees, the
  # commune's own: the outline of each kind of work, the line and the height
  # of each dam, the rows of the fields planted in rows, the brooks given their
  # bed back, and `spots`, the works worth a label, each with its place, its
  # figures and the names people there give to it.
  # Read by app/frontend/territories/plan/*.
  module Drawing
    AREAS = %i[wet way link edge].freeze
    STEP = 5
    # The outline of a kind of work runs where its blurred mask crosses this (of 255).
    EDGE = 110
    # The patches worth a label: at least so many hectares, the largest so many, so many at most by a same stream.
    LABELLED = { wet: [ 1.0, 16, 2 ], link: [ 0.5, 12, nil ] }.freeze
    # The hedges at the foot of most land.
    FEET = 16

    # What goes where, to draw and to ask about; `pilots`: the small valleys where to start (Pilots).
    def drawing(pilots = nil)
      { type: "FeatureCollection", features: [ *pilots&.valleys&.map { |valley| feature(:pilot, outlines(pilots.mask(valley), simplify: 6), valley: valley.number) }, wood, soils, *areas, brooks, *own_basins, *crests, *own_fields, *planted_rows, *lines, *own_ponds, *spots ].compact }.to_json
    end

    # The one of some cells nearest to their middle.
    def middle_cell(cells)
      column, row = [ cells.sum { |i| i % @land.cols }, cells.sum { |i| i / @land.cols } ].map { |sum| sum / cells.size.to_f }
      cells.min_by { |i| Math.hypot((i % @land.cols) - column, (i / @land.cols) - row) }
    end

    private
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
        commune?(*cell_of(x, y))
      end

      def areas
        AREAS.map do |kind|
          here = kinds == self.class::KINDS[kind]
          # The brook runs through its valley.
          here |= kinds == self.class::KINDS[:brook] if kind == :wet
          feature(kind, outlines(here & @commune))
        end
      end

      # The brooks whose bed comes up, as the official map draws them.
      def brooks
        lines = streams.flat_map do |_, points|
          steps(points).slice_when { |a, b| brook?(a) != brook?(b) }.select { |part| part.size > 2 && brook?(part.first) }
        end
        feature(:brook, degrees({ type: "MultiLineString", coordinates: lines }, simplify: 2)) if lines.any?
      end

      # A line, a point every STEP metres at most.
      def steps(points)
        points.each_cons(2).flat_map do |(ax, ay), (bx, by)|
          count = [ (Math.hypot(bx - ax, by - ay) / STEP).ceil, 1 ].max
          Array.new(count) { |k| [ ax + ((bx - ax) * k / count), ay + ((by - ay) * k / count) ] }
        end << points.last
      end

      def brook?((x, y))
        column, row = cell_of(x, y)
        commune?(column, row) && kind_at(column, row) == self.class::KINDS[:brook]
      end

      def own_basins
        rows("basins.txt").each_with_index.select { |basin, _| own?(basin.first) }.flat_map do |basin, k|
          [ feature(:basin, outlines(basins == k + 1), basin_figures(basin)), feature(:dam, outlines(basins == k + 1 + self.class::DAM), basin_figures(basin)) ]
        end
      end

      # The line each dam follows, with the land under it and its top (metres above the sea), and its opening.
      def crests
        rows("basins.txt").select { |basin| own?(basin.first) }.filter_map do |basin|
          crest = crest_of[basin.first] or next
          at = centre(basin.first)
          opening = crest[:points].each_index.min_by { |k| Math.hypot(crest[:points][k][0] - at[0], crest[:points][k][1] - at[1]) }
          feature(:crest, degrees({ type: "LineString", coordinates: crest[:points] }, simplify: nil), { **crest.slice(:grounds, :top), opening:, open_m: basin[8].round(1), **basin_figures(basin) })
        end
      end

      def own_fields
        chosen.map do |rings, kind, figures|
          feature(kind, degrees({ type: "Polygon", coordinates: rings }), figures)
        end
      end

      # The commune's fields that change as a whole: outline, kind, figures.
      def chosen
        @chosen ||= rows("chosen.txt").filter_map do |number, kind, hectares, slope, away, *|
          rings = @fields.fetch(number.to_i - 1).rings
          [ rings, self.class::KINDS.key(kind.to_i), { ha: hectares.round(1), slope:, away_m: away.round(-1) } ] if within?(rings.first)
        end
      end

      # The rows of all the fields planted in rows, by what grows in them.
      def planted_rows
        by_species = Hash.new { |hash, key| hash[key] = [] }
        own_rows.group_by { |row| row.values_at(:field, :number) }.each_value do |plants|
          # A way of the water or a strip of trees cuts a row.
          plants.slice_when { |a, b| b[:k] > a[:k] + 1 }.select { |part| part.size > 2 }.each { |part| by_species[part.first[:row]] << [ part.first[:at], part.last[:at] ] }
        end
        by_species.map { |species, coordinates| feature(:rows, degrees({ type: "MultiLineString", coordinates: }), { species: }) }
      end

      def lines
        bits = Hash.new { |hash, key| hash[key] = [] }
        each_line do |x, y, east, south, _ground, metres, kind|
          ends = [ -0.5, 0.5 ].map { |side| [ @land.frame.west + x + (east * side * metres), @land.frame.north - y - (south * side * metres) ].map { |v| v.round(1) } }
          bits[self.class::KINDS.key(kind.to_i)] << ends
        end
        bits.map { |kind, coordinates| feature(kind, degrees({ type: "MultiLineString", coordinates: })) }
      end

      def own_ponds
        own = rows("ponds.txt").select { |pond| own?(pond.first) }
        [ (feature(:pond, degrees({ type: "MultiPoint", coordinates: own.map { |pond| centre(pond.first) } })) if own.any?) ]
      end

      # --- The works worth a label ---

      def spots
        found = [ *basin_spots, *patch_spots, *field_spots, *foot_spots, *pond_spots ]
        Places.transform(found.map { |_, at, _| at }, @land.frame.srid, 4326).zip(found).map do |(lng, lat), (kind, at, figures)|
          called = kind == :pond ? {} : names.at(*at)
          { type: "Feature", properties: { kind: :spot, work: kind, **figures, **called }, geometry: { type: "Point", coordinates: [ lng.round(6), lat.round(6) ] } }
        end
      end

      def basin_spots = rows("basins.txt").select { |basin| own?(basin.first) }.map { |basin| [ :basin, centre(basin.first), basin_figures(basin) ] }
      def pond_spots = rows("ponds.txt").select { |pond| own?(pond.first) }.map { |cell, drained, volume| [ :pond, centre(cell), { drained_ha: drained.round(1), m3: volume.round(-1) } ] }

      # The hedges at whose foot most land drains.
      def foot_spots
        rows("feet.txt").select { |foot| own?(foot.first) }.max_by(FEET) { |foot| foot[1] }.map { |cell, drained, slope, metres| [ :hedge, centre(cell), { drained_ha: drained.round(1), slope:, long_m: metres.round(-1) } ] }
      end

      def field_spots
        chosen.map { |rings, kind, figures| [ kind, middle_of(rings), figures ] }
      end

      def patch_spots
        LABELLED.flat_map do |kind, (least, number, each)|
          along = { self.class::KINDS[kind] => true, (self.class::KINDS[:brook] if kind == :wet) => true }
          patches = patches_of(along).filter_map do |cells|
            hectares = cells.count { |i| kind_byte(i) == self.class::KINDS[kind] } * Land::CELL * Land::CELL / 1e4
            [ kind, centre(middle_cell(cells)), { ha: hectares.round(1) } ] if hectares >= least
          end
          patches = patches.sort_by { |_, _, figures| -figures[:ha] }
          patches = patches.group_by { |_, at, _| names.stream(*at) || at }.values.flat_map { |own| own.first(each) }.sort_by { |_, _, figures| -figures[:ha] } if each
          patches.first(number)
        end
      end

      # The commune's cells of some kinds, by groups that touch.
      def patches_of(along)
        left = work_bytes.each_byte.with_index.filter_map { |kind, i| i if along[kind] && own?(i) }.to_set
        around = [ -@land.cols, @land.cols ].flat_map { |row| [ row - 1, row, row + 1 ] } + [ -1, 1 ]
        groups = []
        until left.empty?
          group = [ left.first ]
          left.delete(group.first)
          group.each { |i| around.each { |step| group << (i + step) if left.delete?(i + step) } }
          groups << group
        end
        groups
      end

      # A point inside a field, near its middle.
      def middle_of(rings)
        x, y = rings.first.transpose.map { |values| values.sum / values.size }
        return [ x, y ] if inside?(rings, x, y)

        JSON.parse(Territory.connection.select_value(Territory.sanitize_sql([ "SELECT ST_AsGeoJSON(ST_PointOnSurface(ST_MakeValid(ST_GeomFromGeoJSON(?))))", { type: "Polygon", coordinates: rings }.to_json ]))).fetch("coordinates")
      end

      def inside?(rings, x, y)
        rings.sum { |ring| ring.each_cons(2).count { |(ax, ay), (bx, by)| (ay > y) != (by > y) && x < ax + ((bx - ax) * (y - ay) / (by - ay)) } }.odd?
      end

      # --- From the storm's cells to the map ---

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

      # `simplify`: the points that change a shape by fewer metres go; nil keeps them all.
      def degrees(geometry, simplify: 0)
        shape = "ST_SetSRID(ST_GeomFromGeoJSON(:geometry), :srid)"
        shape = "ST_SimplifyPreserveTopology(#{shape}, :simplify)" if simplify
        sql = Territory.sanitize_sql([ "SELECT ST_AsGeoJSON(ST_Transform(#{shape}, 4326), 6)", { geometry: geometry.to_json, srid: @land.frame.srid, simplify: }.compact ])
        JSON.parse(Territory.connection.select_value(sql))
      end
  end
end

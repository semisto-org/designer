module Flood
  # What the water runs on, written for the programs (native/flood): the land
  # of the detailed model, the coarse land far around (which valley drains to
  # which), the streams, and what covers the ground.
  class Land
    # Metres a cell of the storm, and of the coarse land around.
    CELL = 10
    WIDE_CELL = 20
    # How far around the land upstream is looked for: a valley that comes
    # from farther brings less water than it should.
    AROUND = 14_000
    WIDE_ZOOM = 12

    attr_reader :frame

    def initialize(model, settings, directory)
      @model = model
      @settings = settings
      @directory = directory
      box = model.metadata.fetch("frame")
      @frame = Maquette::Frame.new(box, srid: Maquette::Settings.for(model.territory.region).srid, offset: box[0] % 1)
    end

    def cols = @frame.cols / CELL
    def rows = @frame.rows / CELL
    # The box of the storm's cells.
    def box = [ @frame.west, @frame.north - (rows * CELL), @frame.west + (cols * CELL), @frame.north ]

    def wide_box
      west, south, east, north = box
      [ west - AROUND, south - AROUND, west - AROUND + (((east - west + (2 * AROUND)) / WIDE_CELL).ceil * WIDE_CELL), north + AROUND ]
    end

    def parameters
      west, _south, east, north = wide_box
      {
        west: @frame.west, north: @frame.north, fine_cols: @frame.cols, fine_rows: @frame.rows, cell: CELL, cols:, rows:,
        wide_west: west, wide_north: north, wide_cell: WIDE_CELL, wide_cols: ((east - west) / WIDE_CELL).round, wide_rows:
      }
    end

    def write
      write_land
      write_wide
      write_streams
      write_cover
    end

    # The buildings of the official map (Providers::MapShapes) on this land.
    def buildings = @buildings ||= Providers::MapShapes.new(building_map).within(box, srid: @frame.srid)
    # The houses among them: neither sheds nor garages.
    def houses = @houses ||= buildings.reject { |building| building_map["annexes"].to_a.include?(building.kind) }

    # The number of the storm's cell a point lies in; nil outside.
    def cell_at(x, y)
      column, row = ((x - @frame.west) / CELL).floor, ((@frame.north - y) / CELL).floor
      (row * cols) + column if column.between?(0, cols - 1) && row.between?(0, rows - 1)
    end

    # The middle of a cell, in the land's own metres.
    def centre(cell) = [ @frame.west + (((cell % cols) + 0.5) * CELL), @frame.north - (((cell / cols) + 0.5) * CELL) ]

    # What a building covers (m²).
    def area(building) = building.rings.first.each_cons(2).sum { |(ax, ay), (bx, by)| (ax * by) - (bx * ay) }.abs / 2

    # The cells inside some polygons (in the land's own metres): 255, else 0. `touched`: those they only touch too.
    def mask(name, polygons, touched: false)
      return Vips::Image.black(cols, rows) if polygons.empty?

      burn(name, [ [ { type: "MultiPolygon", coordinates: polygons }, 255 ] ], *("-at" if touched))
      Vips::Image.new_from_file(path("#{name}.tif")).copy_memory
    end

    # The cells some lines cross: 255, else 0.
    def mask_lines(name, lines)
      return Vips::Image.black(cols, rows) if lines.empty?

      burn(name, [ [ { type: "MultiLineString", coordinates: lines }, 255 ] ], "-at")
      Vips::Image.new_from_file(path("#{name}.tif")).copy_memory
    end

    # For each cell, which of some polygons it lies in: 1 for the first, 0 for none.
    def numbers(name, polygons)
      return Vips::Image.black(cols, rows).cast(:int) if polygons.empty?

      burn(name, polygons.each_with_index.map { |rings, k| [ { type: "Polygon", coordinates: rings }, k + 1 ] }, type: "Int32")
      Vips::Image.new_from_file(path("#{name}.tif")).copy_memory
    end

    private
      def path(name) = File.join(@directory, name)
      def building_map = Maquette::Settings.for(@model.territory.region).buildings

      # Shapes, each with the value its cells take, laid on the storm's grid.
      def burn(name, shapes, *options, type: "Byte")
        json = { type: "FeatureCollection", crs: { type: "name", properties: { name: "EPSG:#{@frame.srid}" } },
                 features: shapes.map { |geometry, value| { type: "Feature", properties: { value: }, geometry: } } }
        File.write(path("#{name}.geojson"), json.to_json)
        Maquette::Gdal.run("gdal_rasterize", "-q", *options, "-a", "value", "-ot", type, "-co", "PROFILE=BASELINE", "-te", *box, "-ts", cols, rows, path("#{name}.geojson"), path("#{name}.tif"))
      end

      def wide_rows = ((wide_box[3] - wide_box[1]) / WIDE_CELL).ceil

      # The survey kept with the model.
      def write_land
        @model.terrain.open { |file| Maquette::Gdal.run("gdal_translate", "-q", "-of", "ENVI", file.path, path("land.raw")) }
      end

      def write_wide
        west, _south, east, north = wide_box
        corners = Maquette::Frame.new([ west, north - (wide_rows * WIDE_CELL), east, north ], srid: @frame.srid).mercator_box
        world = Maquette::Frame::WORLD
        span = world / (2**WIDE_ZOOM)
        columns = (((corners[0] + (world / 2)) / span).floor..((corners[2] + (world / 2)) / span).floor).to_a
        lines = ((((world / 2) - corners[3]) / span).floor..(((world / 2) - corners[1]) / span).floor).to_a
        tiles = Providers::TerrainTiles.build
        pictures = lines.product(columns).map { |y, x| Vips::Image.new_from_buffer(tiles.fetch(WIDE_ZOOM, x, y).body, "").extract_band(0, n: 3) }
        side = pictures.first.width
        red, green, blue = Vips::Image.arrayjoin(pictures, across: columns.size).bandsplit
        heights = ((red * 256.0) + green + (blue / 256.0) - 32_768).cast(:float)
        File.binwrite(path("around.raw"), heights.write_to_memory)
        pixel = span / side
        File.write(path("around.vrt"), <<~XML)
          <VRTDataset rasterXSize="#{heights.width}" rasterYSize="#{heights.height}">
            <SRS>EPSG:3857</SRS>
            <GeoTransform>#{(columns.first * span) - (world / 2)}, #{pixel}, 0, #{(world / 2) - (lines.first * span)}, 0, #{-pixel}</GeoTransform>
            <VRTRasterBand dataType="Float32" band="1" subClass="VRTRawRasterBand">
              <SourceFilename relativeToVRT="1">around.raw</SourceFilename>
              <ImageOffset>0</ImageOffset><PixelOffset>4</PixelOffset><LineOffset>#{heights.width * 4}</LineOffset><ByteOrder>LSB</ByteOrder>
            </VRTRasterBand>
          </VRTDataset>
        XML
        Maquette::Gdal.run("gdalwarp", "-q", "-overwrite", "-t_srs", "EPSG:#{@frame.srid}", "-te", west, north - (wide_rows * WIDE_CELL), east, north,
                           "-ts", parameters[:wide_cols], wide_rows, "-r", "bilinear", "-of", "ENVI", path("around.vrt"), path("wide.raw"))
      end

      def write_streams
        map = @settings.streams
        category, cover, names = map.fetch("category"), map.fetch("cover"), Array(map["names"])
        near = []
        lines = Providers::MapShapes.new(map).lines(wide_box, srid: @frame.srid, fields: [ category, cover, *names ])
        File.open(path("streams.txt"), "w") do |file|
          lines.each do |said, points|
            next if points.size < 2

            canal = names.any? { |name| said[name].to_s.upcase.include?(map.fetch("canal")) } || (map["navigable"] == said[category] && names.none? { |name| said[name].present? })
            underground = map.fetch("underground").include?(said[cover])
            file.puts [ map.fetch("widths").fetch(said[category].to_s, 1), underground ? 1 : 0, canal ? 1 : 0, points.size, *points.flatten ].join(" ")
            # Those of the land itself keep their name, for who reads the plan.
            near << [ Names.stream(names[0] && said[names[0]], names[1] && said[names[1]]), points ] if !underground && points.any? { |point| within?(point) }
          end
        end
        File.write(path("streams.json"), near.to_json)
      end

      def within?((x, y))
        west, south, east, north = box
        x.between?(west, east) && y.between?(south, north)
      end

      # The class of each cell, told by its colour on the region's picture.
      def write_cover
        bytes = Providers::GeoHttp.get("#{@settings.cover_url}/export", timeout: 60, breaker: false, params: {
          f: "image", format: "png", transparent: false, bbox: box.join(","), bboxSR: @frame.srid, imageSR: @frame.srid, size: "#{cols},#{rows}"
        }).body
        picture = Vips::Image.new_from_buffer(bytes, "").colourspace(:srgb).extract_band(0, n: 3)
        raise Providers::GeoHttp::Unavailable, "a land cover of #{picture.width} × #{picture.height}" unless picture.width == cols && picture.height == rows

        classes = @settings.covers.reduce(Vips::Image.black(cols, rows) + @settings.unknown_cover.index) do |known, cover|
          (picture == cover.colour).bandand.ifthenelse(cover.index, known)
        end
        File.binwrite(path("cover.raw"), classes.cast(:uchar).write_to_memory)
      end
  end
end

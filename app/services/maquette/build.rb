module Maquette
  # Builds a commune's detailed model from what its region publishes: the
  # LiDAR survey at 1 m, the official footprints and the aerial photos. Hours
  # the first time, most of them spent reading the survey's archives; the
  # commune's part of the survey is kept, so an update takes minutes.
  #
  #   survey     the land and what stands on it, cut from the archives
  #   photos     the colours of roofs (summer) and evergreens (spring)
  #   ground     the land as relief tiles
  #   buildings  a roof fitted on each footprint, and the waters
  #   trees      the tops of what else stands
  #
  # The model already there stays served until the new one is complete.
  class Build
    class Failure < StandardError; end

    # The share of the whole each step takes, about.
    STEPS = { "survey" => 0..60, "photos" => 60..75, "ground" => 75..80, "buildings" => 80..90, "trees" => 90..99 }.freeze
    # Beyond the commune's box: the fine land fades there.
    MARGIN = GroundTiles::MARGIN
    # Under this share of cells with a height, the survey does not cover the place.
    KNOWN = 0.3
    COLOURED_CELLS = 60
    WATER = [ 62, 78, 74 ].freeze
    # Two grids, two photos, the land as pictures and the kept survey.
    BYTES_PER_CELL = 14

    def initialize(model, archives: nil, logger: Rails.logger)
      @model = model
      @territory = model.territory
      @settings = Settings.for(@territory.region) or raise Failure, "no detailed model in this region"
      @archives = archives
      @logger = logger
    end

    def call
      @model.update!(status: "running", progress: 0, step: "survey", error: nil, started_at: Time.current)
      @frame = Frame.new(box, srid: @settings.srid, offset: @settings.cell_offset)
      in_workspace do
        read_survey
        read_photos
        pack = Pack.new(File.join(@directory, "model.pack"))
        add_ground(pack)
        buildings = add_buildings(pack)
        trees = add_trees(pack)
        store(pack.close, buildings, trees)
      end
      @model
    end

    private
      # A folder for the heavy temporary files (BYTES_PER_CELL), on the same
      # disk as the drone views being converted. Always the same one: what a
      # build that was killed left there goes when the next one starts (they
      # run one at a time).
      def in_workspace
        @directory = AerialViews::Import.work_root.join("maquette-#{Rails.env.test? ? Process.pid : "build"}").to_s
        FileUtils.rm_rf(@directory)
        FileUtils.mkdir_p(@directory)
        room = Open3.capture2("df", "-Pk", @directory).first.lines.last.split[3].to_i * 1024
        needed = @frame.cols * @frame.rows * BYTES_PER_CELL
        raise Failure, "#{needed / 1.megabyte} MB needed, #{room / 1.megabyte} MB left on the disk" if room < needed

        yield
      ensure
        FileUtils.rm_rf(@directory) if @directory
      end

      def step(name) = @model.advance!(name, STEPS.fetch(name).begin)

      def advance(name, share)
        range = STEPS.fetch(name)
        @model.advance!(name, range.begin + ((range.end - range.begin) * share).floor)
      end

      # The commune's limit in the survey's coordinates.
      def outline
        @outline ||= begin
          text = Territory.connection.select_value(Territory.sanitize_sql([ "SELECT ST_AsGeoJSON(ST_Transform(boundary, ?), 1) FROM territories WHERE id = ?", @settings.srid, @territory.id ]))
          JSON.parse(text).fetch("coordinates")
        end
      end

      def box
        points = outline.flat_map(&:first)
        xs = points.map(&:first).minmax
        ys = points.map(&:last).minmax
        [ xs[0] - MARGIN, ys[0] - MARGIN, xs[1] + MARGIN, ys[1] + MARGIN ]
      end

      def in_commune?(x, y) = outline.any? { |rings| rings.count { |ring| Rings.inside?(ring, x, y) }.odd? }

      # --- The survey ---

      def read_survey
        step("survey")
        shares = { terrain: 0.0, surface: 0.0 }
        @grids = shares.keys.index_with { |name| HeightGrid.create(File.join(@directory, "#{name}.raw"), @frame) }
        kept = shares.keys.select { |name| restore(name) }
        missing = shares.keys - kept
        return if missing.empty?

        archives # asked once, before the threads
        lock = Mutex.new
        told = 0
        failures = Queue.new
        done = Queue.new
        # Two long downloads at once; only this thread touches the database.
        threads = missing.map do |name|
          Thread.new do
            Providers::RasterArchive.new(archives.fetch(name)).each_band(@frame.box, progress: ->(share) { lock.synchronize { shares[name] = share } }) do |band, col, row|
              @grids[name].write(band, col, row)
            end
            done << name
          rescue StandardError => e
            failures << e
          end
        end
        until threads.none?(&:alive?) && done.empty?
          sleep 1
          share = lock.synchronize { shares.values_at(*missing).sum / missing.size }
          advance("survey", told = share) if share - told >= 0.01
          # Kept as soon as it is there: a restart then only reads the other.
          keep(done.pop) until done.empty?
        end
        raise failures.pop unless failures.empty?

        raise Failure, "the survey does not cover the commune" if @grids[:terrain].known_share < KNOWN
      end

      def archives
        @archives ||= @settings.archives_at(@territory.center.x, @territory.center.y)
      end

      # The commune's part of the survey, kept from an earlier build of the
      # same box.
      def restore(name)
        attachment = @model.public_send(name)
        return false unless attachment.attached? && @model.metadata["frame"] == @frame.box

        attachment.open do |file|
          Gdal.run("gdal_translate", "-q", "-of", "ENVI", file.path, @grids[name].path)
        end
        @grids[name] = HeightGrid.new(@grids[name].path, @frame)
        true
      end

      def keep(name)
        path = File.join(@directory, "#{name}.tif")
        Gdal.run("gdal_translate", "-q", "-co", "COMPRESS=DEFLATE", "-co", "PREDICTOR=2", "-co", "TILED=YES", "-co", "BIGTIFF=IF_SAFER",
                 Gdal.describe(@grids[name], File.join(@directory, "#{name}.vrt")), path)
        File.open(path, "rb") { |file| @model.public_send(name).attach(io: file, filename: "#{name}.tif", content_type: "image/tiff", identify: false) }
        @model.update!(metadata: @model.metadata.merge("frame" => @frame.box))
        File.delete(path)
      end

      # --- The colours ---

      def read_photos
        step("photos")
        urls = { summer: @settings.summer_photos, spring: @settings.spring_photos }.reject { |_, list| list.empty? }
        wanted = ->(square) { touches_commune?(square) }
        @photos = {}
        urls.each_with_index do |(season, list), k|
          @photos[season] = Photo.new(list, @frame, File.join(@directory, "#{season}.rgb")).fetch(wanted:)
          advance("photos", (k + 1.0) / urls.size)
        end
      end

      def touches_commune?(square)
        west, south, east, north = square
        points = outline.flat_map(&:first)
        points.any? { |x, y| x.between?(west, east) && y.between?(south, north) } || in_commune?((west + east) / 2, (south + north) / 2)
      end

      # --- The land ---

      def add_ground(pack)
        step("ground")
        geometry = JSON.parse(Territory.connection.select_value(Territory.sanitize_sql([ "SELECT ST_AsGeoJSON(ST_Transform(boundary, 3857), 1) FROM territories WHERE id = ?", @territory.id ])))
        boundary = { type: "FeatureCollection", crs: { type: "name", properties: { name: "EPSG:3857" } }, features: [ { type: "Feature", properties: {}, geometry: } ] }
        GroundTiles.new(@grids[:terrain], boundary, @directory).each { |z, x, y, bytes| pack.add("ground/#{z}/#{x}/#{y}", bytes) }
      end

      # --- The buildings ---

      def add_buildings(pack)
        step("buildings")
        @footprints = Providers::MapShapes.new(@settings.buildings).within(@frame.box, srid: @frame.srid)
        fit = BuildingFit.new(@grids[:terrain], @grids[:surface])
        own = @footprints.select { |footprint| in_commune?(*footprint.rings.first.first) }
        fitted = own.each_with_index.filter_map do |footprint, k|
          advance("buildings", k.fdiv(own.size)) if (k % 500).zero?
          building = fit.call(id: footprint.id, kind: footprint.kind, rings: footprint.rings)
          building&.tap { |b| b.colours = colours(b) }
        rescue StandardError => e
          # One odd footprint does not stop a commune.
          @logger.warn("[maquette] building #{footprint.id}: #{e.class}: #{e.message.to_s.first(200)}")
          nil
        end
        homes = fitted.group_by { |b| TileFiles.locate(@frame.world(b.x, b.y)) }
        waters = find_waters.group_by { |surface, _| TileFiles.locate(@frame.world(*surface.points.first.first.first(2))) }
        (homes.keys | waters.keys).each do |tile|
          pack.add("buildings/#{TileFiles::ZOOM}/#{tile.join("/")}", ActiveSupport::Gzip.compress(TileFiles.buildings(homes.fetch(tile, []), waters.fetch(tile, []), tile, @frame)))
        end
        { "count" => fitted.size, "measured" => fitted.count(&:measured), "faces" => fitted.sum { |b| b.faces.size } }
      end

      # Each water of the commune with its colour on the photo.
      def find_waters
        return [] unless @settings.waters

        water = Water.new(@grids[:terrain])
        Providers::MapShapes.new(@settings.waters).within(@frame.box, srid: @frame.srid).filter_map do |shape|
          next unless in_commune?(*shape.rings.first.first)

          surface = water.call(id: shape.id, kind: shape.kind, rings: shape.rings) or next
          [ surface, @photos[:summer]&.colour(surface.cells) || WATER ]
        end
      end

      # A slope in the shade is darker on the photo, and the page lights it
      # again: half its own colour, half the building's.
      def colours(building)
        photo = @photos[:summer]
        cells = building.faces.map { |face| cells_of(building, face) }
        whole = photo&.colour(cells.flatten(1).then { |all| all.each_slice([ all.size / COLOURED_CELLS, 1 ].max).map(&:first) }) || [ 140, 110, 98 ]
        cells.map do |own|
          seen = photo&.colour(own.each_slice([ own.size / COLOURED_CELLS, 1 ].max).map(&:first)) if own.size > 5
          seen ? whole.zip(seen).map { |a, b| (a + b) / 2 } : whole
        end
      end

      def cells_of(building, face)
        south, north = face.ring.map { |p| p[1] }.minmax
        ((@frame.row_of(building.y + north))..(@frame.row_of(building.y + south))).flat_map do |row|
          Rings.crossings([ face.ring ], @frame.y_of(row) - building.y).flat_map do |from, to|
            (@frame.col_of(building.x + from + 0.7)..@frame.col_of(building.x + to - 0.7)).map { |col| [ col, row ] }
          end
        end
      end

      # --- The trees ---

      SQUARE = 512

      def add_trees(pack)
        step("trees")
        finder = Trees.new(@grids[:terrain], @grids[:surface], summer: @photos.fetch(:summer), spring: @photos[:spring])
        squares = (0...@frame.rows).step(SQUARE).to_a.product((0...@frame.cols).step(SQUARE).to_a)
        near = Hash.new { |hash, key| hash[key] = [] }
        @footprints.each do |footprint|
          points = footprint.rings.first
          cols = points.map { |x, _| (@frame.col_of(x)) }.minmax
          rows = points.map { |_, y| (@frame.row_of(y)) }.minmax
          ((rows[0] - 10) / SQUARE..(rows[1] + 10) / SQUARE).each { |j| ((cols[0] - 10) / SQUARE..(cols[1] + 10) / SQUARE).each { |i| near[[ j, i ]] << footprint.rings } }
        end
        tiles = Hash.new { |hash, key| hash[key] = [] }
        squares.each_with_index do |(row, col), k|
          advance("trees", k.fdiv(squares.size)) if (k % 40).zero?
          square = [ @frame.west + col, @frame.north - row - SQUARE, @frame.west + col + SQUARE, @frame.north - row ]
          next unless touches_commune?(square)

          finder.in(square, inside: outline, buildings: near.fetch([ row / SQUARE, col / SQUARE ], [])).each do |tree|
            tiles[TileFiles.locate(@frame.world(tree.x, tree.y))] << tree
          end
        end
        tiles.each { |tile, list| pack.add("trees/#{TileFiles::ZOOM}/#{tile.join("/")}", ActiveSupport::Gzip.compress(TileFiles.trees(list, tile, @frame))) }
        { "count" => tiles.values.sum(&:size) }
      end

      def store(pack, buildings, trees)
        File.open(pack.path, "rb") do |file|
          @model.pack.attach(io: file, filename: "model.pack", content_type: "application/octet-stream", identify: false)
        end
        @model.update!(
          status: "ready", progress: 100, step: nil, error: nil, built_at: Time.current, tile_index: pack.index,
          metadata: @model.metadata.merge("buildings" => buildings, "trees" => trees, "level" => @grids[:terrain].level, "bytes" => pack.size, "format" => TileFiles::VERSION,
                                          "attribution" => @settings.attribution)
        )
      end
  end
end

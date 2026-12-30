module Relief
  # Fetches the first relief of a map (Relief::FirstRelief): the photo and the
  # heights at the same time, each kept as soon as it is there so that the page
  # can show the place while the ground still comes. No surface, no land cover,
  # nothing warmed up and nothing graded: it is only there to draw the outline.
  class FirstImport
    # Once the ground is there, it does not wait longer than this for a slow photo (s).
    PHOTO_PATIENCE = 6
    PHOTO_MAX_PX = 2_048
    MAX_MISSING_SHARE = TerrainImport::MAX_MISSING_SHARE

    # Refused with a reason of ours, to show as it is.
    class Failure < StandardError; end

    def initialize(terrain, provider: nil, logger: Rails.logger)
      @terrain = terrain
      @map = terrain.map
      @provider = provider || Providers::Elevation.for(@map.region)
      @logger = logger
    end

    def call
      raise Failure, I18n.t("relief.errors.unavailable") unless @provider
      raise Failure, I18n.t("relief_start.errors.no_place") unless @map.center

      @extent = FirstRelief.extent(@map.center, provider: @provider, wide: @terrain.metadata["wide"] == true)
      start!
      keep(gather)
      # The outline was drawn and its real relief came first: this one has nothing left to do.
      @terrain.destroy if @map.reload.terrain&.ready?
      @terrain
    rescue Failure => e
      fail!(e.message)
    rescue ActiveRecord::RecordNotFound
      nil # Asked again, or replaced by the real one, while it was coming.
    rescue StandardError => e
      @logger.error("[relief] first relief of map #{@map.id} failed: #{e.class}: #{e.message}")
      Sentry.capture_exception(e) if defined?(Sentry) && Sentry.initialized?
      fail!(I18n.t("relief_start.errors.provider"))
    end

    private
      # Asked again after a failure: the photo of the same place is still good.
      def start!
        @photographed = @terrain.texture.attached? && same_place?
        @terrain.grid.purge
        @terrain.texture.purge unless @photographed
        @terrain.update!(
          status: "running", progress: 0, error: nil, started_at: Time.current, fetched_at: nil, provider: @provider.key,
          west: @extent.west, north: @extent.north, step: @extent.step, cols: @extent.cols, rows: @extent.rows,
          cell_size_m: @extent.cell_size_m, lat0: @extent.lat0, margin_m: @extent.margin_m,
          z_unit: Raster::Z_UNIT, nodata: Raster::NODATA, extent: @extent.polygon_wgs84,
          metadata: @photographed ? @terrain.metadata.slice("wide", "photo", "texture")
            : @terrain.metadata.slice("wide").merge("photo" => @provider.dataset?(:texture) ? "coming" : "none")
        )
      end

      def same_place?
        @terrain.provider == @provider.key && @terrain.cols == @extent.cols && @terrain.rows == @extent.rows &&
          [ [ @terrain.west, @extent.west ], [ @terrain.north, @extent.north ] ].all? { |was, is| was && (was - is).abs < 0.5 }
      end

      # The photo is stored as soon as it comes. Threads only do HTTP, this one writes.
      def gather
        came = Queue.new
        photo = @provider.dataset?(:texture) && !@photographed
        ask(came, :ground) { heights }
        ask(came, :photo) { @provider.texture(@extent, max_px: PHOTO_MAX_PX) } if photo

        ground = nil
        while ground.nil? || photo
          what, answer = came.pop(timeout: ground && PHOTO_PATIENCE)
          case what
          when :ground
            ground = answer
          else
            # Here, refused, or slower than one waits for.
            photo = false
            keep_photo(answer)
          end
        end
        # Said once the photo is there: the page that tells it still shows the place.
        raise ground if ground.is_a?(Exception)

        ground
      end

      def ask(came, what)
        Thread.new do
          came << [ what, yield ]
        rescue StandardError => e
          came << [ what, e ]
        end
      end

      def heights
        (0...@extent.cells).each_slice(@provider.chunk_size).flat_map do |indexes|
          @provider.sample(:terrain, indexes.map { |index| @extent.point(index) }, @extent)
        end
      end

      def keep_photo(photo)
        @logger.warn("[relief] no photo for the first relief of map #{@map.id}: #{photo.class}: #{photo.message}") if photo.is_a?(Exception)
        found = photo.is_a?(Hash)
        @terrain.reload
        @terrain.texture.attach(io: StringIO.new(photo[:bytes]), filename: "ortho.jpg", content_type: "image/jpeg", identify: false) if found
        @terrain.update!(
          progress: 50,
          metadata: @terrain.metadata.merge("photo" => found ? "there" : "none", "texture" => found ? { "width" => photo[:width], "height" => photo[:height] } : nil).compact
        )
      end

      def keep(heights)
        missing = heights.count(&:nil?)
        raise Failure, I18n.t("relief.errors.mostly_missing", share: (100.0 * missing / heights.size).round) if missing > heights.size * MAX_MISSING_SHARE

        packed = Raster.pack_heights(heights)
        @terrain.reload
        @terrain.grid.attach(io: StringIO.new(packed.bytes), filename: "terrain.bin", content_type: "application/octet-stream", identify: false)
        @terrain.update!(
          status: "ready", progress: 100, error: nil, fetched_at: Time.current,
          z_min: packed.z_min, z_max: packed.z_max, nodata_count: packed.nodata_count,
          metadata: @terrain.metadata.merge(
            "provider" => @provider.key, "attribution" => @provider.attribution,
            "sources" => { "terrain" => @provider.dataset_label(:terrain) }.merge(@terrain.texture.attached? ? { "texture" => @provider.dataset_label(:texture) } : {}).compact
          )
        )
      end

      def fail!(message)
        @terrain.update!(status: "failed", error: message, progress: 0)
        @terrain
      rescue ActiveRecord::ActiveRecordError
        nil
      end
  end
end

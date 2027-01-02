module Walks
  # The relief of a map, copied for its client's walk: lighter for a phone
  # (fewer cells on a large land, a smaller aerial picture), and its own files,
  # erased with it.
  class Rasters
    # Above it one cell in two, in three… is kept, of the ground and of all that lies on it.
    CELLS = 320_000
    PICTURE_SIDE = 1400
    PICTURE_QUALITY = 72
    CELLS_TYPE = "application/gzip"

    # terrain: the map's relief (MapTerrain), ready.
    def initialize(terrain)
      raise ClientWalk::Refused, I18n.t("relief_walk.errors.no_relief") unless terrain&.ready? && terrain.grid.attached?
      @terrain = terrain
      @every = Math.sqrt(terrain.cols * terrain.rows / CELLS.to_f).ceil.clamp(1, 12)
    end

    # What the page needs to read the files, and nothing else of the import.
    def geometry
      surface = terrain.metadata["surface"] if terrain.surface.attached?
      {
        "crs" => terrain.crs, "west" => terrain.west, "north" => terrain.north, "step" => terrain.step * every, "cols" => cols, "rows" => rows,
        "cellSizeM" => terrain.cell_size_m * every, "lat0" => terrain.lat0, "marginM" => terrain.margin_m,
        "zMin" => terrain.z_min, "zMax" => terrain.z_max, "zUnit" => terrain.z_unit, "nodata" => terrain.nodata,
        "surface" => surface && { "zMin" => surface["z_min"], "zMax" => surface["z_max"], "zUnit" => surface["z_unit"] },
        "landcover" => terrain.landcover.attached?, "texture" => picture && { "width" => picture.width, "height" => picture.height },
        "attribution" => terrain.metadata["attribution"].to_s.first(200)
      }
    end

    def files
      {
        grid: cells(terrain.grid, 2),
        surface: (cells(terrain.surface, 2) if terrain.surface.attached?),
        landcover: (cells(terrain.landcover, 1) if terrain.landcover.attached?),
        # Written again from its pixels: nothing the original carried beside them.
        texture: (file(picture.jpegsave_buffer(Q: PICTURE_QUALITY, strip: true), "image/jpeg") if picture)
      }.compact
    end

    private
      attr_reader :terrain, :every

      # The first cell of each step stays where it was: the grid keeps its corner.
      def cols = ((terrain.cols - 1) / every) + 1
      def rows = ((terrain.rows - 1) / every) + 1

      def fewer(attachment, bytes)
        raw = attachment.download
        return raw if every == 1
        cells = raw.unpack(bytes == 2 ? "v*" : "C*")
        kept = (0...rows).flat_map { |row| (0...cols).map { |col| cells[(row * terrain.cols + col) * every] } }
        kept.pack(bytes == 2 ? "v*" : "C*")
      end

      def picture
        return @picture if defined?(@picture)
        @picture = lighter(terrain.texture.download) if terrain.texture.attached?
      rescue Vips::Error
        @picture = nil
      end

      # It lies on the grid from corner to corner: cut where the cells kept end.
      def lighter(bytes)
        image = Vips::Image.new_from_buffer(bytes, "")
        across, down = [ [ cols, terrain.cols ], [ rows, terrain.rows ] ].map { |kept, all| (kept - 1) * every / (all - 1).to_f }
        image.crop(0, 0, (image.width * across).round.clamp(1, image.width), (image.height * down).round.clamp(1, image.height))
             .thumbnail_image(PICTURE_SIDE, height: PICTURE_SIDE, size: :down)
      end

      # Kept as they travel: half the weight on a phone.
      def cells(attachment, bytes) = file(ActiveSupport::Gzip.compress(fewer(attachment, bytes)), CELLS_TYPE)

      # Named after nothing: neither the map nor the place.
      def file(bytes, type) = { io: StringIO.new(bytes), filename: "walk", content_type: type, identify: false }
  end
end

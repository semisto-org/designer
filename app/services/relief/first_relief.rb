module Relief
  # The first relief of a place: an address is known, its outline is not. A
  # few hundred metres around it on coarse cells, one request to the region's
  # elevation service, and the aerial photo: enough to stand on the land,
  # recognise it and draw its outline on it. The real relief
  # (Relief::TerrainImport) needs that outline and comes after.
  #
  # It lives in a row of its own (`map.first_terrain`): the MCP's catchments
  # and sections, the published 3D, the storm checks… all read `map.terrain`
  # and never see it. This class says what it covers (`extent`) and what the
  # page is told about it (`as_json`).
  class FirstRelief
    SPAN_M = 400.0
    # « Voir plus large »: a farm's address is in its yard, its field further on.
    WIDE_SPAN_M = 1_000.0
    # The SPW answers this many points in a few seconds; the IGN takes 5,000 at most.
    MOST_POINTS = 12_000
    CELLS_M = [ 4.0, 5.0, 6.0, 8.0, 10.0, 15.0, 20.0, 30.0 ].freeze
    # How far apart the heights really are where the service holds coarser
    # ones than the cells asked for (it draws smoothly between them).
    SOURCE_M = { "copernicus_dem" => 30.0 }.freeze

    # The same of the relief a map has, or will have: nil where the heights are as fine as the cells.
    def self.source_m(map)
      SOURCE_M[map.terrain&.ready? ? map.terrain.provider : Providers::Elevation.for(map.region)&.key]
    end

    # A square around `center`: the finest cells one request can fill.
    def self.extent(center, provider:, wide: false)
      span = wide || SOURCE_M.key?(provider.key) ? WIDE_SPAN_M : SPAN_M
      point = [ center.x, center.y, center.x, center.y ]
      most = [ MOST_POINTS, provider.chunk_size ].min
      CELLS_M.each do |cell|
        extent = Extent.around(point, cell_size_m: cell, margin_m: span / 2)
        return extent if extent.cells <= most
      end
      Extent.around(point, cell_size_m: CELLS_M.last, margin_m: span / 2)
    end

    def initialize(map)
      @map = map
    end

    # The first relief of the place the map has now, whatever became of it. The
    # one of an address since put right is not it.
    def terrain
      first = @map.first_terrain
      first if first && (first.west.nil? || here?(first))
    end

    # The ground one has is the one asked for: nothing to fetch again.
    def covers?(wide:)
      terrain = self.terrain
      provider = Providers::Elevation.for(@map.region)
      return false unless terrain&.ready? && provider

      extent = self.class.extent(@map.center, provider:, wide:)
      [ extent.west, extent.north, extent.cols ] == [ terrain.west, terrain.north, terrain.cols ]
    end

    # file_url: gives the address of each raster, from its kind and version.
    def as_json(file_url: nil)
      terrain = self.terrain
      provider = Providers::Elevation.for(@map.region)
      {
        available: provider.present?, providerLabel: provider&.label,
        hasPlace: @map.center.present?,
        relief: terrain && {
          status: status_of(terrain), startedAt: (terrain.started_at || terrain.updated_at)&.iso8601,
          # The photo comes before the heights, or never: said as it is.
          photo: terrain.metadata["photo"], photoUrl: (file_url.call("texture", terrain) if file_url && terrain.texture.attached?),
          error: terrain.error, wide: terrain.metadata["wide"] == true,
          cellM: terrain.cell_size_m, sourceM: SOURCE_M[terrain.provider],
          spanM: (terrain.margin_m * 2 if terrain.margin_m),
          grid: (terrain.as_grid(url_for: ->(kind) { file_url.call(kind, terrain) }) if file_url && terrain.ready?)
        }
      }
    end

    private
      # The middle of the map stands on it: its address, or its outline once drawn.
      def here?(first)
        return true unless @map.center

        x, y = Mercator.forward(@map.center.x, @map.center.y)
        x.between?(first.west, first.west + (first.cols - 1) * first.step) && y.between?(first.north - (first.rows - 1) * first.step, first.north)
      end

      # An import that died with its worker is a failure one can start again.
      def status_of(terrain)
        return terrain.status if terrain.ready? || terrain.failed? || terrain.in_progress?

        "failed"
      end
  end
end

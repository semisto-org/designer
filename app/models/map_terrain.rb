# The relief of a map (see the migration): import state, grid geometry and
# the rasters as Active Storage blobs. The browser reads the rasters as typed
# arrays and computes drainage, rain, sun and station on its own.
#
# A territory (« Territoire ») has one too, coarser and terrain only, read by
# the MCP's get_catchment: exactly one of map and territory is set.
#
# `detail_key`: nil for the relief everything reads. A territory adds windows
# (Relief::DetailWindow); a map without an outline, its first relief (FIRST,
# Relief::FirstImport), which only the 3D view of who draws it ever shows.
class MapTerrain < ApplicationRecord
  STATUSES = %w[pending running ready failed].freeze
  FILES = %w[grid surface landcover texture].freeze
  # An import that has said nothing for this long is considered dead (worker
  # restarted mid-job) and can be relaunched.
  STALE_AFTER = 45.minutes
  FIRST = "first".freeze
  # The first relief is one request: silent for this long, it is lost.
  FIRST_STALE_AFTER = 4.minutes

  belongs_to :map, optional: true
  belongs_to :territory, optional: true

  has_one_attached :grid
  has_one_attached :surface
  has_one_attached :landcover
  has_one_attached :texture

  validates :status, inclusion: { in: STATUSES }
  validate :one_owner

  # The map or the territory whose relief this is.
  def owner = map || territory

  def ready? = status == "ready"
  def failed? = status == "failed"
  def first? = detail_key == FIRST

  # Pending or running, and still alive.
  def in_progress?
    %w[pending running].include?(status) && updated_at > (first? ? FIRST_STALE_AFTER : STALE_AFTER).ago
  end

  # A provider failure (worth another try), not a place too large.
  def retriable? = metadata["retriable"] == true

  # A failed import that will run again on its own (ReliefImportJob), or
  # whose retry is due and about to be picked up.
  def retry_scheduled?
    failed? && retry_at.present? && retry_at > 10.minutes.ago
  end

  # Where the import stands, for the MCP: queued, running (with progress),
  # retrying (failed, next attempt at retry_at), failed (and why) or ready.
  def state
    phase =
      if ready? then "ready"
      elsif retry_scheduled? then "retrying"
      elsif failed? then "failed"
      elsif !in_progress? then "stalled"
      elsif status == "running" then "running"
      else "queued"
      end
    {
      status: phase, progress: (progress if phase == "running"), error: (error if %w[retrying failed].include?(phase)),
      attempts:, max_attempts: ReliefImportJob::RETRY_WAITS.size + 1,
      queued_at: (queued_at&.iso8601 if phase == "queued"), started_at: (started_at&.iso8601 if phase == "running"),
      retry_at: (retry_at&.iso8601 if phase == "retrying"), ready_at: (fetched_at&.iso8601 if phase == "ready"),
      cell_size_m:
    }.compact
  end

  def version = (fetched_at || updated_at).to_i.to_s

  def file(kind)
    return nil unless FILES.include?(kind.to_s)

    attachment = public_send(kind)
    attachment.attached? ? attachment : nil
  end

  def stats = metadata.fetch("stats", {})

  # The grid's WGS84 bounding box (cell centres ± half a cell).
  def bounds
    return nil unless west && north && step && cols && rows

    half = step / 2.0
    west_lng, north_lat = Relief::Mercator.inverse(west - half, north + half)
    east_lng, south_lat = Relief::Mercator.inverse(west + (cols - 1) * step + half, north - (rows - 1) * step - half)
    { south: south_lat, west: west_lng, north: north_lat, east: east_lng }
  end

  # What the editor panel needs: state and key numbers, no grid.
  def as_summary
    {
      status:, progress:, error:,
      fetchedAt: fetched_at&.iso8601,
      startedAt: started_at&.iso8601,
      cellSizeM: cell_size_m, cols:, rows:,
      stats: stats.transform_keys { |k| k.camelize(:lower) },
      sources: metadata.fetch("sources", {}),
      warnings: metadata.fetch("warnings", []),
      attribution: metadata["attribution"],
      layers: { surface: surface.attached?, landcover: landcover.attached?, texture: texture.attached? }
    }
  end

  # The grid geometry the 3D page needs to decode the rasters.
  def as_grid(url_for:)
    {
      version:, crs:, west:, north:, step:, cols:, rows:, cellSizeM: cell_size_m, lat0:, marginM: margin_m,
      zMin: z_min, zMax: z_max, zUnit: z_unit, nodata:,
      surface: surface.attached? ? metadata["surface"]&.slice("z_min", "z_max", "z_unit")&.transform_keys { |k| k.camelize(:lower) } : nil,
      landcover: landcover.attached?,
      texture: texture.attached? ? metadata["texture"]&.slice("width", "height") : nil,
      files: FILES.index_with { |kind| file(kind) ? url_for.call(kind) : nil },
      stats: stats.transform_keys { |k| k.camelize(:lower) },
      sources: metadata.fetch("sources", {}),
      attribution: metadata["attribution"],
      fetchedAt: fetched_at&.iso8601
    }
  end

  private
    def one_owner
      errors.add(:base, I18n.t("relief.errors.one_owner")) unless [ map_id || map, territory_id || territory ].compact.size == 1
    end
end

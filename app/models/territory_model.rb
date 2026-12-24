# A commune's detailed model: the land at 1.5 m, every building under its own
# roof, every tree at its measured height (Maquette::Build). Built in the
# background when somebody of the team asks, then served as small tiles read
# out of one stored file, and rebuilt on demand: the one before stays up
# meanwhile.
class TerritoryModel < ApplicationRecord
  STATUSES = %w[pending running ready failed].freeze
  # A build says where it is at least every few minutes; silent for this
  # long, it is dead (its worker was replaced) and can be started again.
  STALE_AFTER = 30.minutes
  # Listing pages never need the index: it is read tile by tile.
  scope :light, -> { select(column_names - %w[tile_index]) }

  belongs_to :territory
  belongs_to :requested_by, class_name: "User", optional: true

  has_one_attached :pack
  # The commune's part of the survey, kept for updates.
  has_one_attached :terrain
  has_one_attached :surface

  validates :status, inclusion: { in: STATUSES }

  def built? = built_at.present?
  def in_progress? = %w[pending running].include?(status) && [ updated_at, queued_at ].compact.max > STALE_AFTER.ago
  def stalled? = %w[pending running].include?(status) && !in_progress?
  def version = "#{Maquette::TileFiles::VERSION}-#{built_at.to_i}"

  # Starts a build, unless one is under way. True when it was started.
  def request!(user)
    with_lock do
      next false if persisted? && status != "ready" && in_progress? && queued_at.present?

      update!(status: "pending", step: nil, progress: 0, error: nil, attempts: 0, queued_at: Time.current, requested_by: user)
      TerritoryModelJob.perform_later(self)
      true
    end
  end

  def advance!(step, progress)
    update_columns(step:, progress: progress.clamp(0, 99), updated_at: Time.current)
  end

  # What the page and the AI are told. A model being updated stays readable:
  # `built_at` says when the one shown was made.
  def state
    figures = built? ? { built_at: built_at.iso8601, buildings: metadata.dig("buildings", "count"), measured: metadata.dig("buildings", "measured"), trees: metadata.dig("trees", "count") } : {}
    { status: shown_status, step:, progress: (progress if in_progress?), **figures }.compact
  end

  def shown_status
    return "waiting" if status == "pending" && queued_at&.future?
    return "interrupted" if stalled?

    status == "pending" ? "queued" : status
  end

  # The bytes of one tile, nil when the model has nothing there.
  def tile(kind, z, x, y)
    offset, length = self.class.where(id:).pick(Arel.sql("tile_index -> #{self.class.connection.quote("#{kind}/#{z}/#{x}/#{y}")}"))
    return unless offset

    pack.blob.service.download_chunk(pack.blob.key, offset...(offset + length))
  end
end

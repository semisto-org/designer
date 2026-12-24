# A record made in the background from what a region publishes, hours the
# first time (a commune's detailed model, a storm replayed on it), then
# served in pieces read out of one stored file. Made again on demand: the one
# before stays up meanwhile.
#
# Columns: status, step, progress, attempts, error, queued_at, started_at,
# built_at, tile_index, metadata, requested_by_id. The class says its job
# (`builder`).
module BuiltInBackground
  extend ActiveSupport::Concern

  STATUSES = %w[pending running ready failed].freeze
  # A build says where it is at least every few minutes; silent for this
  # long, it is dead (its worker was replaced) and can be started again.
  STALE_AFTER = 30.minutes

  included do
    # Listing pages never need the index: it is read piece by piece.
    scope :light, -> { select(column_names - %w[tile_index]) }
    scope :silent, -> { where(status: %w[pending running], updated_at: ..STALE_AFTER.ago).where(queued_at: ..Time.current) }

    belongs_to :territory
    belongs_to :requested_by, class_name: "User", optional: true
    has_one_attached :pack

    validates :status, inclusion: { in: STATUSES }
  end

  def built? = built_at.present?
  def in_progress? = %w[pending running].include?(status) && [ updated_at, queued_at ].compact.max > STALE_AFTER.ago
  def stalled? = %w[pending running].include?(status) && !in_progress?

  # Starts a build, unless one is under way. True when it was started.
  def request!(user)
    with_lock do
      next false if persisted? && status != "ready" && in_progress? && queued_at.present?

      update!(status: "pending", step: nil, progress: 0, error: nil, attempts: 0, queued_at: Time.current, requested_by: user)
      builder.perform_later(self)
      true
    end
  end

  def advance!(step, progress)
    update_columns(step:, progress: progress.clamp(0, 99), updated_at: Time.current)
  end

  def shown_status
    return "waiting" if status == "pending" && queued_at&.future?
    return "interrupted" if stalled?

    status == "pending" ? "queued" : status
  end

  # Where it stands, for its page and for the AI.
  def progress_state = { status: shown_status, step:, progress: (progress if in_progress?) }

  # The bytes of one piece of the pack, nil when there is none.
  def piece(key)
    offset, length = self.class.where(id:).pick(Arel.sql("tile_index -> #{self.class.connection.quote(key)}"))
    return unless offset

    pack.blob.service.download_chunk(pack.blob.key, offset...(offset + length))
  end
end

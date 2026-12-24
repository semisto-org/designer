# Makes in the background what a territory shows of its land (a detailed
# model, a storm), one at a time for the whole app: each reads gigabytes or
# keeps processors busy for long. A subclass says which (`build`) and what
# cannot be tried again (`HOPELESS`).
class TerritoryBuildJob < ApplicationJob
  queue_as :default
  limits_concurrency to: 1, key: "territory_model", group: "territory_builds", duration: 6.hours if respond_to?(:limits_concurrency)
  discard_on ActiveRecord::RecordNotFound, ActiveJob::DeserializationError

  RETRY_WAITS = [ 10.minutes, 1.hour, 6.hours ].freeze
  HOPELESS = [].freeze

  # A build that says nothing any more lost its worker (a server restarted
  # without warning): it starts again, from what it had kept.
  def self.resume_silent(records)
    records.light.silent.find_each { |record| perform_later(record) if record.touch }
  end

  def perform(record)
    # Built meanwhile by another run of this job.
    return if record.status == "ready"

    build(record)
  rescue *self.class::HOPELESS => e
    record.update!(status: "failed", error: "unavailable")
    Rails.logger.warn("[#{self.class.name}] territory #{record.territory_id}: #{e.message}")
  rescue StandardError => e
    Rails.logger.error("[#{self.class.name}] territory #{record.territory_id}: #{e.class}: #{e.message}")
    Sentry.capture_exception(e) if defined?(Sentry) && Sentry.initialized?
    # Only failures count: a deployment that stops a build runs it again.
    wait = RETRY_WAITS[record.attempts]
    return record.update!(status: "failed", error: "interrupted") unless wait

    record.update!(status: "pending", step: nil, attempts: record.attempts + 1, queued_at: wait.from_now)
    self.class.set(wait:).perform_later(record)
  end
end

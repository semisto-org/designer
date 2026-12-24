# Builds a commune's detailed model (Maquette::Build), one commune at a time
# for the whole app: it reads gigabytes and keeps a processor busy.
class TerritoryModelJob < ApplicationJob
  queue_as :default
  limits_concurrency to: 1, key: "territory_model", duration: 6.hours if respond_to?(:limits_concurrency)
  discard_on ActiveRecord::RecordNotFound, ActiveJob::DeserializationError

  RETRY_WAITS = [ 10.minutes, 1.hour, 6.hours ].freeze

  # A build that says nothing any more lost its worker (a server restarted
  # without warning): it starts again, from what it had kept.
  def self.resume
    TerritoryModel.light.where(status: %w[pending running], updated_at: ..TerritoryModel::STALE_AFTER.ago)
                  .where(queued_at: ..Time.current).find_each { |model| perform_later(model) if model.touch }
  end

  def perform(model)
    # Built meanwhile by another run of this job.
    return if model.status == "ready"

    Maquette::Build.new(model).call
  rescue Maquette::Build::Failure, Maquette::Settings::Unavailable => e
    model.update!(status: "failed", error: "unavailable")
    Rails.logger.warn("[maquette] territory #{model.territory_id}: #{e.message}")
  rescue StandardError => e
    Rails.logger.error("[maquette] territory #{model.territory_id}: #{e.class}: #{e.message}")
    Sentry.capture_exception(e) if defined?(Sentry) && Sentry.initialized?
    # Only failures count: a deployment that stops a build runs it again.
    wait = RETRY_WAITS[model.attempts]
    return model.update!(status: "failed", error: "interrupted") unless wait

    model.update!(status: "pending", step: nil, attempts: model.attempts + 1, queued_at: wait.from_now)
    self.class.set(wait:).perform_later(model)
  end
end

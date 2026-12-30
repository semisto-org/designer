# Fetches a map's first relief (Relief::FirstImport): one request, a few
# seconds, while someone watches. One at a time per map, and ahead of the
# long work of the queue.
class FirstReliefJob < ApplicationJob
  queue_as :default
  queue_with_priority(-10)
  limits_concurrency to: 1, key: ->(terrain) { terrain.id }, duration: MapTerrain::FIRST_STALE_AFTER if respond_to?(:limits_concurrency)
  discard_on ActiveRecord::RecordNotFound, ActiveJob::DeserializationError

  def perform(terrain)
    Relief::FirstImport.new(terrain).call
  end
end

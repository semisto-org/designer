# Each night, the maps whose drawing changed are read for new risks, told to
# their designer (Risks::Watch).
class RisksWatchJob < ApplicationJob
  queue_as :default

  def perform
    Risks::Watch.check_all
  end
end

# Every evening, the people who asked to hear about frost on a map
# (Climate::FrostAlerts, their own number of days ahead), then the maps with
# potted plants (Climate::FrostPush): « rentre le basilic » before the night
# it freezes.
class FrostPushJob < ApplicationJob
  queue_as :default

  def perform
    Climate::FrostAlerts.deliver_all
    Climate::FrostPush.deliver_all
  end
end

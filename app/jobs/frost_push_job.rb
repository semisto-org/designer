# Every evening, the maps with potted plants hear about a coming frost
# (Climate::FrostPush): « rentre le basilic » before the night it freezes.
class FrostPushJob < ApplicationJob
  queue_as :default

  def perform
    Climate::FrostPush.deliver_all
  end
end

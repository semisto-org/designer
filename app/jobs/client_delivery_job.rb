# E-mails the guests of a client channel what the team wrote (Clients::Delivery).
class ClientDeliveryJob < ApplicationJob
  queue_as :default
  discard_on ActiveJob::DeserializationError

  def perform(channel)
    Clients::Delivery.new(channel).deliver
  end
end

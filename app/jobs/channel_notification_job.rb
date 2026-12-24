# Tells a channel's readers about a new (or edited) message, off the request.
class ChannelNotificationJob < ApplicationJob
  queue_as :default
  discard_on ActiveJob::DeserializationError

  # `only_mentions`: user ids, after an edit that added mentions.
  def perform(message, only_mentions: nil)
    return if message.deleted?
    Collab::ChannelNotifier.new(message).deliver(only_mentions:)
  end
end

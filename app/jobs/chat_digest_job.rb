# Sends the e-mail digest of a map's live discussion or of a team's channel (Collab::ChatDigest).
class ChatDigestJob < ApplicationJob
  queue_as :default
  discard_on ActiveJob::DeserializationError

  def perform(room)
    Collab::ChatDigest.new(room).deliver
  end
end

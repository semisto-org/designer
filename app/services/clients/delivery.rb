module Clients
  # The guests' side of a client channel: what the team writes reaches them by
  # e-mail (they have no bell and no app). A minute after a message, so that
  # three short ones make one e-mail and a slip can still be taken back; a
  # guest who read them on their page meanwhile gets nothing. Nobody gets a
  # message twice (`client_guests.emailed_until`), nor their own.
  class Delivery
    DELAY = 1.minute
    MAX_MESSAGES = 20

    def self.schedule(message)
      others = message.client_channel.guests.active.where(emails: true).where.not(id: message.client_guest_id)
      ClientDeliveryJob.set(wait: DELAY).perform_later(message.client_channel) if others.exists?
    end

    def initialize(channel)
      @channel = channel
    end

    # Returns the guests e-mailed.
    def deliver
      @channel.guests.active.where(emails: true).order(:id).select do |guest|
        guest.with_lock do
          messages = unread_for(guest)
          next false if messages.empty?
          ClientMailer.messages(guest, messages.map(&:id)).deliver_later
          guest.update_columns(emailed_until: messages.last.created_at)
        end
      end
    end

    private
      def unread_for(guest)
        since = [ guest.last_read_at, guest.emailed_until, guest.created_at ].compact.max
        @channel.messages.visible.where("client_messages.client_guest_id IS DISTINCT FROM ?", guest.id)
          .where("client_messages.created_at > ?", since).chronological.last(MAX_MESSAGES)
      end
  end
end

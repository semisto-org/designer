module Collab
  # Where a message of a team's channel, or of a project's client channel
  # (for the people of its team), goes, as in a map's discussion
  # (CommentNotifier): a mention is e-mailed at once, the bell and the phones
  # hear of every message (ChatAlert), the rest waits for the digest
  # (ChatDigest). Someone who chose « Rien » on the channel gets nothing. On a
  # hub's map, those who follow it in My Semisto are warned over there (HubAlert).
  class ChannelNotifier
    def initialize(message)
      @message = message
      @channel = message.room
    end

    # Returns the people e-mailed for a mention.
    def deliver(only_mentions: nil)
      elsewhere = @message.is_a?(ClientMessage) ? HubAlert.tell(@message, only: only_mentions) : []
      mentioned = mentioned_recipients(only_mentions || @message.mentioned_user_ids).reject { |user| elsewhere.include?(user.id) }
      mentioned.each { |user| mail(user).deliver_later }
      return mentioned if only_mentions

      ChatAlert.new(@message).deliver(elsewhere:)
      ChatDigest.schedule(@channel)
      mentioned
    end

    private
      def mail(user)
        @message.is_a?(ClientMessage) ? CommentMailer.client_mention(@message, user) : CommentMailer.channel_mention(@message, user)
      end

      def mentioned_recipients(ids)
        people = @channel.chat_participants.where(id: ids, comment_emails: true).where.not(id: @message.human_author_id).to_a
        levels = CommentSubscription.chat_levels(people, @channel)
        people.reject { |user| levels[user.id] == "none" }
      end
  end
end

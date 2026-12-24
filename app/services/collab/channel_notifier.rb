module Collab
  # Where a message of a team's channel goes, as in a map's discussion
  # (CommentNotifier): a mention is e-mailed at once, the bell and the phones
  # hear of every message (ChatAlert), the rest waits for the digest
  # (ChatDigest). Someone who chose « Rien » on the channel gets nothing.
  class ChannelNotifier
    def initialize(message)
      @message = message
      @channel = message.team_channel
    end

    # Returns the people e-mailed for a mention.
    def deliver(only_mentions: nil)
      mentioned = mentioned_recipients(only_mentions || @message.mentioned_user_ids)
      mentioned.each { |user| CommentMailer.channel_mention(@message, user).deliver_later }
      return mentioned if only_mentions

      ChatAlert.new(@message).deliver
      ChatDigest.schedule(@channel)
      mentioned
    end

    private
      def mentioned_recipients(ids)
        people = @channel.chat_participants.where(id: ids, comment_emails: true).where.not(id: @message.author_id).to_a
        levels = CommentSubscription.chat_levels(people, @channel)
        people.reject { |user| levels[user.id] == "none" }
      end
  end
end

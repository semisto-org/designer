module Collab
  # Where a new message of a map's discussion or of a team's channel reaches each member, at once
  # (Michael, 2026-11-04): the bell in the app's header (NotificationsChannel)
  # and their phones (ChatPush). E-mail follows on its own rhythm
  # (CommentNotifier for a mention, ChatDigest for the rest).
  #
  # Reached: the discussion's members but the author, by their level on
  # it (CommentSubscription.chat_level: every message, only mentions, or
  # nothing), each channel by their switch in « Mon compte »
  # (`chat_notify_app`, `chat_notify_push`).
  class ChatAlert
    def initialize(comment)
      @comment = comment
      @room = comment.room
    end

    # `elsewhere`: ids of those My Semisto warns (HubAlert); their phone, if it
    # has this app, still rings from here.
    # Returns the users reached (whatever the channel).
    def deliver(elsewhere: [])
      reached = recipients
      reached.each do |user|
        next if !user.chat_notify_app || elsewhere.include?(user.id)
        NotificationsChannel.broadcast_to(user, { type: "chat", **where, commentId: @comment.id, mention: mentioned?(user) })
      end
      push_ids = reached.select(&:chat_notify_push).map(&:id).sort
      ChatPushJob.perform_later(@comment, push_ids) if push_ids.any? && PushDevice.where(user_id: push_ids).exists?
      reached
    end

    def recipients
      members = @room.chat_participants.where.not(id: @comment.human_author_id).to_a
      levels = CommentSubscription.chat_levels(members, @room)
      members.select do |user|
        case levels[user.id]
        when "all" then true
        when "mentions" then mentioned?(user)
        else false
        end
      end
    end

    private
      # The map's discussion, its client channel, or the team's channel. The
      # phone app of before the client channel only knows the first and leaves
      # what has no mapId alone.
      def where
        case @room
        when TeamChannel then { channelId: @room.id }
        when ClientChannel then { clientMapId: @room.map_id }
        else { mapId: @room.id }
        end
      end

      def mentioned?(user) = @comment.mentioned_user_ids.include?(user.id)
  end
end

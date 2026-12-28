module Collab
  # A channel's message in the same shape as a map's (CommentSerializer), so
  # one component shows both. A channel has no land: nothing is cited nor
  # pinned.
  class ChannelMessageSerializer
    def initialize(channel, user)
      @channel = channel
      @user = user
    end

    def call(message)
      return MessagePlaceholder.new(message).as_json if message.deleted?
      clappers = message.applauded_by_ids
      {
        id: message.id,
        parentId: message.parent_id,
        body: message.body,
        voice: message.voice_json(Rails.application.routes.url_helpers.voice_channel_message_path(@channel, message)),
        author: { id: message.author_id, name: message.author.display_name, avatarUrl: message.author.avatar_url },
        createdAt: message.created_at.iso8601,
        editedAt: message.edited_at&.iso8601,
        mentions: message.mentioned_user_ids.filter_map { |id| handles[id] && { id:, handle: handles[id] } },
        applause: { count: clappers.size, mine: clappers.include?(@user.id), names: clappers.first(5).filter_map { |id| people_by_id[id]&.display_name } },
        features: [],
        canEdit: message.written_by?(@user) && @channel.chat_open?,
        canDelete: message.written_by?(@user) || team_admin?
      }
    end

    def mentionable
      people.reject { |u| u.id == @user.id }.map { |u| { id: u.id, name: u.display_name, handle: handles[u.id], avatarUrl: u.avatar_url } }
    end

    private
      def people = @people ||= @channel.chat_participants.order(:id).includes(avatar_attachment: :blob).to_a
      def people_by_id = @people_by_id ||= people.index_by(&:id)
      def handles = @handles ||= Mentions.handles(people)

      def team_admin?
        return @team_admin if defined?(@team_admin)
        @team_admin = @channel.organization.admin?(@user)
      end
  end
end

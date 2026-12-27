module Collab
  # A message of a project's client channel for the people of its team, in
  # the same shape as a map's (CommentSerializer) so one component shows
  # both. A guest's message is marked `client`: whoever answers sees at once
  # who is reading.
  class ClientMessageSerializer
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
        voice: message.voice_json(Rails.application.routes.url_helpers.voice_map_client_message_path(@channel.map, message)),
        # Below zero: a guest is nobody's account.
        author: { id: message.author_id || -message.client_guest_id, name: message.author_name, avatarUrl: message.author_avatar_url },
        client: message.from_client?,
        createdAt: message.created_at.iso8601,
        editedAt: message.edited_at&.iso8601,
        mentions: message.mentioned_user_ids.filter_map { |id| handles[id] && { id:, handle: handles[id] } },
        applause: { count: clappers.size, mine: clappers.include?(@user.id), names: clappers.first(5).filter_map { |id| people_by_id[id]&.display_name } },
        features: [],
        location: message.lnglat,
        photo: message.map_photo && { id: message.map_photo.id, caption: message.map_photo.caption, video: message.map_photo.video? },
        document: message.map_document && CommentSerializer.document_json(@channel.map, message.map_document),
        canEdit: message.written_by?(@user) && @channel.chat_open?,
        canDelete: message.written_by?(@user) || @channel.map.manageable_by?(@user)
      }
    end

    def mentionable
      people.reject { |u| u.id == @user.id }.map { |u| { id: u.id, name: u.display_name, handle: handles[u.id], avatarUrl: u.avatar_url } }
    end

    private
      def people = @people ||= @channel.chat_participants.order(:id).includes(avatar_attachment: :blob).to_a
      def people_by_id = @people_by_id ||= people.index_by(&:id)
      def handles = @handles ||= Mentions.handles(people)
  end
end

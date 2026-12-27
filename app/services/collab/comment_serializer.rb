module Collab
  # JSON for the comments API. Bodies stay plain text: the client renders
  # them as text and highlights the `mentions` handles it is given.
  class CommentSerializer
    def initialize(map, user)
      @map = map
      @user = user
    end

    def call(comment)
      return MessagePlaceholder.new(comment).as_json if comment.deleted?
      applauses = comment.applauses.to_a
      names = comment.chat? ? chat_handles : handles
      {
        id: comment.id,
        # The message it answers, in a thread of the map's discussion.
        parentId: comment.parent_id,
        body: comment.body,
        voice: comment.voice_json(Rails.application.routes.url_helpers.voice_map_comment_path(@map, comment)),
        author: author_json(comment),
        # The team's colleague wrote it, at the request of this member.
        agent: comment.by_agent? ? { id: comment.agent_id, name: comment.agent.name, requestedBy: comment.author.display_name } : nil,
        # She was asked something by this message: where that stands.
        agentRun: comment.mentioned_agent_ids.any? ? agent_run_json(comment) : nil,
        createdAt: comment.created_at.iso8601,
        editedAt: comment.edited_at&.iso8601,
        mentions: comment.mentioned_user_ids.filter_map { |id| names[id] && { id:, handle: names[id] } } + agent_mentions(comment),
        applause: {
          count: applauses.size,
          mine: applauses.any? { |a| a.user_id == @user.id },
          names: applauses.first(5).map { |a| a.user.display_name }
        },
        features: comment.cited_features.map { |f| { id: f.id, name: feature_label(f), layer: f.layer, kind: f.kind } },
        location: comment.lnglat,
        photo: comment.map_photo && { id: comment.map_photo.id, caption: comment.map_photo.caption, video: comment.map_photo.kind == "video" },
        document: comment.map_document && self.class.document_json(@map, comment.map_document),
        # « À voir sur place »: the task it became.
        fieldCheck: comment.field_check && { taskId: comment.field_check.id, done: comment.field_check.done? },
        canEdit: comment.written_by?(@user),
        canDelete: comment.author_id == @user.id || @map.manageable_by?(@user)
      }
    end

    # People who can be @mentioned in a thread: everyone with access (the
    # discussion's members for the map's own thread) but the current user.
    def mentionable(commentable = nil)
      pool = commentable.is_a?(Map) ? chat_participants : participants
      names = commentable.is_a?(Map) ? chat_handles : handles
      people = pool.reject { |u| u.id == @user.id }.map do |u|
        { id: u.id, name: u.display_name, handle: names[u.id], avatarUrl: u.avatar_url }
      end
      # The team's colleague, for the members of her team only (a negative id
      # keeps her apart from the people).
      colleague = @map.colleague_for(@user)
      people.unshift({ id: -colleague.id, name: colleague.name, handle: colleague.handle, avatarUrl: colleague.avatar_url, agent: true }) if colleague
      people
    end

    # The colleague on this map, as everyone in its discussion sees her.
    def colleague
      agent = @map.colleague
      agent && { id: agent.id, name: agent.name, avatarUrl: agent.avatar_url, canAsk: @map.colleague_for(@user).present? }
    end

    # How a cited element reads in a message: its name, or its kind and number.
    # Mirrors chatFeatureLabel() in the client, which types it after « # ».
    def self.feature_label(feature)
      number = feature.try(:plant_number)
      [ feature.comment_title, ("n° #{number}" if number) ].compact.join(" ")
    end

    def feature_label(feature) = self.class.feature_label(feature)

    # A document joined to a message, for the people who can open the map.
    def self.document_json(map, document)
      blob = document.file.attached? ? document.file.blob : nil
      url = ->(size) { Rails.application.routes.url_helpers.file_map_document_path(map, document, size:) }
      {
        id: document.id, title: document.title, filename: blob&.filename&.to_s, kind: document.kind,
        byteSize: blob&.byte_size, inLibrary: document.in_library?,
        previewUrl: document.preview ? url.call(document.preview == "image" ? "large" : "original") : nil,
        downloadUrl: url.call("download")
      }
    end

    private
      def author_json(comment)
        return { id: 0, name: comment.agent.name, avatarUrl: comment.agent.avatar_url } if comment.by_agent?
        { id: comment.author_id, name: comment.author.display_name, avatarUrl: comment.author.avatar_url }
      end

      def agent_mentions(comment)
        ids = comment.mentioned_agent_ids
        return [] if ids.empty?
        TeamAgent.where(id: ids).map { |agent| { id: -agent.id, handle: agent.handle } }
      end

      def agent_run_json(comment)
        run = AgentRun.where(source: comment).order(:id).last
        run && { status: run.status, name: run.team_agent.name }
      end

      def participants = @participants ||= @map.participants.order(:id).to_a
      def handles = @handles ||= Collab::Mentions.handles(participants)
      def chat_participants = @chat_participants ||= @map.chat_participants.order(:id).to_a
      def chat_handles = @chat_handles ||= Collab::Mentions.handles(chat_participants)
  end
end

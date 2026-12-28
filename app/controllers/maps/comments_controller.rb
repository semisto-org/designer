module Maps
  # Discussions on a map: one thread per commentable object (the map, a
  # feature…). Every member of the map, viewers included, can read and
  # write an element's thread; the map's own thread is its live discussion,
  # for its members only (Map#chat_member?). Only the author edits; the
  # author or the owner deletes.
  class CommentsController < ApplicationController
    include MapScoped
    include CommentScoped
    include VoicedMessages

    before_action :set_map
    before_action :set_commentable, only: %i[index create read]
    before_action :set_comment, only: %i[show update destroy voice]
    before_action :set_parent, only: :create

    # One thread: its comments, whether I follow it, who I can mention, who
    # my next comment will e-mail.
    # Opening a thread marks it as read (the previous read time is returned
    # so the client can show what is new), unless the client only peeks: the
    # phone app reads the discussion when the map opens, for its pins and
    # its unread count, before anyone has looked at it.
    def index
      comments = @commentable.comments.shown.chronological.includes(:author, :agent, :map_photo, :field_check, { map_document: { file_attachment: :blob } }, applauses: :user)
      last_read = CommentRead.find_by(user: Current.user, commentable: @commentable)&.last_read_at
      payload = {
        commentable: { type: @commentable.class.name, id: @commentable.id, key: @commentable.comment_key, title: @commentable.comment_title },
        comments: comments.map { |c| comment_serializer.call(c) },
        subscribed: CommentSubscription.subscribed?(Current.user, @commentable),
        # The map's discussion: how much of it reaches me (all, mentions, none).
        level: (CommentSubscription.chat_level(Current.user, @commentable) if @commentable.is_a?(Map)),
        lastReadAt: last_read&.iso8601,
        members: comment_serializer.mentionable(@commentable),
        # « Collègue IA »: the team's colleague when she is switched on for this map.
        colleague: comment_serializer.colleague,
        # False on a map whose plan has no discussion any more: read only.
        open: (@map.chat_open? if @commentable.is_a?(Map)),
        # Messages can be answered in a thread (Threaded).
        threads: @commentable.is_a?(Map),
        notified: Collab::CommentNotifier.recipients_for(@commentable, Current.user)&.map(&:display_name),
        commentEmails: Current.user.comment_emails
      }
      CommentRead.mark!(Current.user, @commentable) unless params[:peek].present?
      render json: payload
    end

    # One message, as this person sees it (the live discussion reads each
    # message it is told about, MapChatChannel).
    def show
      render json: comment_serializer.call(@comment)
    end

    # The sound of a spoken message.
    def voice = serve_voice(@comment)

    # The person has the thread open and saw the latest messages.
    def read
      CommentRead.mark!(Current.user, @commentable)
      head :no_content
    end

    # Every thread of the map with its latest comment and an unread flag.
    def threads
      render json: { threads: Collab::ThreadList.new(@map, Current.user).call, commentEmails: Current.user.comment_emails }
    end

    def create
      return refuse_closed_chat if @commentable.is_a?(Map) && !@map.chat_open?
      comment = @commentable.comments.new(body: comment_body, author: Current.user, parent: @parent, **pointers)
      return unless take_voice(comment)
      if comment.save
        render json: comment_serializer.call(comment), status: :created
      else
        render_errors comment
      end
    end

    def update
      return refuse_closed_chat if @comment.chat? && !@map.chat_open?
      return render json: { message: t("collab.comments.errors.author_only") }, status: :forbidden unless @comment.written_by?(Current.user)
      if @comment.update(body: comment_body, **pointers.slice(:feature_ids))
        render json: comment_serializer.call(@comment)
      else
        render_errors @comment
      end
    end

    def destroy
      unless @comment.author_id == Current.user.id || @role == "owner"
        return render json: { message: t("collab.comments.errors.cannot_delete") }, status: :forbidden
      end
      @comment.soft_delete!
      head :no_content
    end

    private
      def set_comment
        messages = @map.discussion_comments
        @comment = (action_name == "show" ? messages.shown : messages.visible).find(params[:id])
        require_chat_member_for(@comment)
      end

      # The message answered in a thread; deleted meanwhile, its thread still
      # takes answers while it has some.
      def set_parent
        id = params.require(:comment)[:parent_id].presence or return
        @parent = @commentable.comments.shown.find_by(id:)
        render json: { message: t("collab.chat.errors.thread_gone") }, status: :unprocessable_entity unless @parent
      end

      def comment_body
        params.require(:comment).permit(:body)[:body]
      end

      # What a message points at on the map: cited elements, a pinned spot
      # (lng, lat), a photo of the map (one an editor uploaded), a document.
      def pointers
        attrs = params.require(:comment).permit(:lng, :lat, :map_photo_id, :map_document_id, feature_ids: [])
        pointers = {}
        pointers[:feature_ids] = Array(attrs[:feature_ids]).map(&:to_i) if attrs.key?(:feature_ids)
        pointers[:location] = [ attrs[:lng], attrs[:lat] ] if attrs[:lng].present? && attrs[:lat].present?
        pointers[:map_photo] = @map.photos.find_by(id: attrs[:map_photo_id]) if attrs[:map_photo_id].present?
        pointers[:map_document] = @map.all_documents.find_by(id: attrs[:map_document_id]) if attrs[:map_document_id].present?
        pointers
      end
  end
end

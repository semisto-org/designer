# The team's side of a project's client channel (« Avec le client »): the
# same answers as the comments API of a map (Maps::CommentsController), so
# the client code treats both alike, plus who is on the other side.
module Maps
  class ClientMessagesController < ApplicationController
    include ClientChannelScoped
    include VoicedMessages

    before_action :set_message, only: %i[show update destroy voice]
    before_action :require_open_channel!, only: %i[create update]

    def index
      last_read = CommentRead.find_by(user: Current.user, commentable: @channel)&.last_read_at
      messages = @channel.messages.shown.chronological.includes(:client_guest, :map_photo, author: { avatar_attachment: :blob }, map_document: { file_attachment: :blob })
      payload = {
        commentable: { type: "ClientChannel", id: @map.id, key: "client:#{@map.id}", title: @channel.name },
        comments: messages.map { message_serializer.call(_1) },
        subscribed: CommentSubscription.chat_subscribed?(Current.user, @channel),
        level: CommentSubscription.chat_level(Current.user, @channel),
        lastReadAt: last_read&.iso8601,
        members: message_serializer.mentionable,
        open: @channel.chat_open?,
        threads: true,
        commentEmails: Current.user.comment_emails
      }
      CommentRead.mark!(Current.user, @channel) unless params[:peek].present?
      render json: payload
    end

    def show
      render json: message_serializer.call(@message)
    end

    # The sound of a spoken message.
    def voice = serve_voice(@message)

    def create
      # Words sent to nobody would look sent.
      return render(json: { message: t("messages.client.errors.no_guest"), code: "no_guest" }, status: :unprocessable_entity) unless @channel.guests.active.exists?
      parent_id = params.require(:comment)[:parent_id].presence
      parent = @channel.messages.shown.find_by(id: parent_id) if parent_id
      return render(json: { message: t("collab.chat.errors.thread_gone") }, status: :unprocessable_entity) if parent_id && !parent
      message = @channel.messages.new(author: Current.user, body: message_params[:body], parent:, **pointers)
      return unless take_voice(message)
      return render_errors(message) unless message.save
      render json: message_serializer.call(message), status: :created
    end

    def update
      return render(json: { message: t("collab.comments.errors.author_only") }, status: :forbidden) unless @message.written_by?(Current.user)
      return render_errors(@message) unless @message.update(body: message_params[:body])
      render json: message_serializer.call(@message)
    end

    def destroy
      unless @message.written_by?(Current.user) || @role == "owner"
        return render json: { message: t("collab.comments.errors.cannot_delete") }, status: :forbidden
      end
      @message.soft_delete!
      head :no_content
    end

    def read
      CommentRead.mark!(Current.user, @channel)
      head :no_content
    end

    def subscribe
      level = params.require(:level).to_s
      return render(json: { message: t("collab.chat.notify.invalid") }, status: :unprocessable_entity) unless CommentSubscription::CHAT_LEVELS.include?(level)
      subscription = CommentSubscription.set_chat_level(Current.user, @channel, level)
      render json: { level:, subscribed: !subscription.muted }
    end

    private
      def set_message
        messages = @channel.messages
        @message = (action_name == "show" ? messages.shown : messages.visible).find(params[:id])
      end

      def message_params = params.require(:comment).permit(:body, :lng, :lat, :map_photo_id, :map_document_id)

      # A spot on the land, a photo and a document of the map.
      def pointers
        attrs = message_params
        {
          location: ([ attrs[:lng], attrs[:lat] ] if attrs[:lng].present? && attrs[:lat].present?),
          map_photo: (@map.photos.find_by(id: attrs[:map_photo_id]) if attrs[:map_photo_id].present?),
          map_document: (@map.all_documents.find_by(id: attrs[:map_document_id]) if attrs[:map_document_id].present?)
        }.compact
      end
  end
end

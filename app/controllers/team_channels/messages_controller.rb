# The conversation of a team's channel: the same answers as the comments API
# of a map (Maps::CommentsController), so the client treats both alike.
module TeamChannels
  class MessagesController < ApplicationController
    include TeamChannelScoped
    include VoicedMessages

    before_action :set_channel
    before_action :set_message, only: %i[show update destroy voice]
    before_action :require_open_channel!, only: %i[create update]

    def index
      last_read = CommentRead.find_by(user: Current.user, commentable: @channel)&.last_read_at
      payload = {
        commentable: { type: "TeamChannel", id: @channel.id, key: "channel:#{@channel.id}", title: @channel.name },
        comments: @channel.messages.shown.chronological.includes(author: { avatar_attachment: :blob }).map { message_serializer.call(_1) },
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
      parent_id = params.require(:comment)[:parent_id].presence
      parent = @channel.messages.shown.find_by(id: parent_id) if parent_id
      return render(json: { message: t("collab.chat.errors.thread_gone") }, status: :unprocessable_entity) if parent_id && !parent
      message = @channel.messages.new(author: Current.user, body: body_param, parent:)
      return unless take_voice(message)
      return render_errors(message) unless message.save
      render json: message_serializer.call(message), status: :created
    end

    def update
      return render(json: { message: t("collab.comments.errors.author_only") }, status: :forbidden) unless @message.written_by?(Current.user)
      return render_errors(@message) unless @message.update(body: body_param)
      render json: message_serializer.call(@message)
    end

    def destroy
      unless @message.written_by?(Current.user) || @channel.organization.admin?(Current.user)
        return render json: { message: t("messages.errors.cannot_delete") }, status: :forbidden
      end
      @message.soft_delete!
      head :no_content
    end

    def read
      CommentRead.mark!(Current.user, @channel)
      head :no_content
    end

    # How much of the channel reaches me (all, mentions, none).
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

      def body_param = params.require(:comment).permit(:body)[:body]
  end
end

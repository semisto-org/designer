# Loads the @channel of a request for the people who can read it (404 for
# everyone else: a restricted channel does not leak that it exists).
module TeamChannelScoped
  extend ActiveSupport::Concern

  private
    def set_channel
      @channel = TeamChannel.readable_by(Current.user).find_by(id: params[:channel_id] || params[:id])
      head :not_found unless @channel
    end

    # Archived, or the team is no longer on Team: read only.
    def require_open_channel!
      return if @channel.chat_open?
      key = @channel.archived? ? "archived" : "plan"
      render json: { message: t("messages.errors.#{key}"), code: "channel_#{key}" }, status: :forbidden
    end

    def require_channel_manager!
      return if @channel.manageable_by?(Current.user)
      render json: { message: t("messages.errors.not_yours") }, status: :forbidden
    end

    def message_serializer
      @message_serializer ||= Collab::ChannelMessageSerializer.new(@channel, Current.user)
    end
end

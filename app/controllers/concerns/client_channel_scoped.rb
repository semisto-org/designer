# Loads the client channel of @map (« Avec le client ») for the people who
# edit it. Anyone else, readers of the map included, gets a 404: that a
# client is being talked to is not theirs to know.
module ClientChannelScoped
  extend ActiveSupport::Concern
  include MapScoped

  included do
    before_action :set_map
    before_action :set_client_channel
  end

  private
    def set_client_channel
      return head(:not_found) unless ClientChannel.shown_to?(Current.user, @map)
      @channel = ClientChannel.for(@map)
    end

    # The plan ended or the map is archived: read only.
    def require_open_channel!
      return if @channel.chat_open?
      key = @map.archived? ? "archived" : "plan"
      render json: { message: t("messages.client.errors.#{key}"), code: "client_channel_#{key}" }, status: :forbidden
    end

    def message_serializer
      @message_serializer ||= Collab::ClientMessageSerializer.new(@channel, Current.user)
    end
end

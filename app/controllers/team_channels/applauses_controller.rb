# Applaud a channel's message (one per person) or take it back.
module TeamChannels
  class ApplausesController < ApplicationController
    include TeamChannelScoped

    before_action :set_channel

    def create = applaud(true)
    def destroy = applaud(false)

    private
      def applaud(clap)
        message = @channel.messages.visible.find(params[:message_id])
        message.applaud!(Current.user, clap)
        render json: message_serializer.call(message)
      end
  end
end

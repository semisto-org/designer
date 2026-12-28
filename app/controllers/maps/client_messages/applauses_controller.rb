# Applaud a message of the client channel (one per person) or take it back.
module Maps
  module ClientMessages
    class ApplausesController < ApplicationController
      include ClientChannelScoped

      def create = applaud(true)
      def destroy = applaud(false)

      private
        def applaud(clap)
          message = @channel.messages.visible.find(params[:client_message_id])
          message.applaud!(Current.user, clap)
          render json: message_serializer.call(message)
        end
    end
  end
end

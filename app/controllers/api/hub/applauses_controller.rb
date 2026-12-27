module Api
  module Hub
    # Applauds a message (once per person), or takes it back.
    class ApplausesController < BaseController
      before_action :set_message

      def create
        applaud(true)
      end

      def destroy
        applaud(false)
      end

      private
        def set_message
          set_room
          @message = @room.chat_messages.visible.find(params[:message_id])
        end

        def applaud(clap)
          @message.applaud!(@member, clap)
          show(@message)
        end
    end
  end
end

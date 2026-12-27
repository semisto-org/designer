module Api
  module Hub
    # Applauds a message (once per person), or takes it back.
    class ApplausesController < BaseController
      before_action :set_message

      def create
        @message.applauses.find_or_create_by!(user: @member)
        show(@message.reload)
      rescue ActiveRecord::RecordNotUnique
        show(@message.reload)
      end

      def destroy
        @message.applauses.where(user: @member).destroy_all
        show(@message.reload)
      end

      private
        def set_message
          @map = maps.find(params[:map_id])
          @message = @map.comments.visible.find(params[:message_id])
        end
    end
  end
end

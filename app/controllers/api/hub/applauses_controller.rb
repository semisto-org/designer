module Api
  module Hub
    # Applauds a message (once per person), or takes it back.
    class ApplausesController < BaseController
      before_action :set_message

      def create
        @message.applauses.find_or_create_by!(user: @member)
        show
      rescue ActiveRecord::RecordNotUnique
        show
      end

      def destroy
        @message.applauses.where(user: @member).destroy_all
        show
      end

      private
        def set_message
          @map = maps.find(params[:map_id])
          @message = @map.comments.visible.find(params[:message_id])
        end

        def show = render(json: { message: message_json(@message.reload) })
    end
  end
end

# « À voir sur place », from what a client answered on the land.
module Maps
  module ClientWalks
    class LooksController < ApplicationController
      include ClientWalkScoped

      def create
        message = @channel.messages.visible.where.not(client_guest_id: nil).find(params.require(:message_id))
        task, created = Walks::Look.note!(@map, message, by: Current.user, url: messages_client_url(@map))
        render json: { look: { taskId: task.id, done: task.done? }, walk: walk_json }, status: created ? :created : :ok
      end
    end
  end
end

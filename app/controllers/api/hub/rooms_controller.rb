module Api
  module Hub
    # The list: each project, what was last said in it and what waits there.
    class RoomsController < BaseController
      def index
        rooms = Collab::Rooms.new(@member).projects.select { |room| room[:teamId] == @link.organization_id }
        render json: {
          member: { id: @member.id, name: @member.display_name },
          rooms: rooms.map { |room| room.slice(:id, :name, :address, :open, :boundary, :unread, :mentions, :last).merge(url: map_messages_url(room[:id])) }
        }
      end

      private
        def map_messages_url(id) = "#{request.base_url}/messages/maps/#{id}"
    end
  end
end

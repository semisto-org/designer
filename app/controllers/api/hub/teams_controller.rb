module Api
  module Hub
    # Which team a key opens: what the other side shows its admin once the key
    # is pasted. Nobody is named yet, so nothing said on a map is here.
    class TeamsController < BaseController
      skip_before_action :set_member
      skip_around_action :in_their_language

      def show
        team = @link.organization
        render json: { team: { id: team.id, name: team.name, maps: team.maps.active.count } }
      end
    end
  end
end

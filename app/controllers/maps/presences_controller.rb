# « Mes cartes »: who is on which of my maps right now (MapPresence), asked
# every half-minute by the page while it is in sight. Only the maps the
# person may open; never themselves.
module Maps
  class PresencesController < ApplicationController
    def show
      ids = Map.active.where(id: Current.user.map_memberships.select(:map_id))
        .or(Map.active.where(organization_id: Current.user.organization_memberships.select(:organization_id)))
        .pluck(:id)
      render json: { maps: MapPresence.on(ids, except: Current.user.id) }
    end
  end
end

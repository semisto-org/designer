# « Diagnostic du jardin » (GardenDiagnosis), a view of the project: the page,
# then its JSON, because reading thirty years of sun takes a moment. Anyone on
# the map reads it; overhead lines only count for its editors, as networks
# are never shown to viewers. On the free plan the remarks about safety come
# in full and the others by subject and number only.
module Maps
  class DiagnosesController < ApplicationController
    include MapScoped

    before_action :set_map

    def show
      respond_to do |format|
        format.html do
          render inertia: "maps/diagnoses/show", props: {
            map: { id: @map.id, name: @map.name, role: @role, teamId: @map.organization_id, areaM2: @map.area_m2, boundary: @map.geometry_geojson(:boundary),
                   offerBuilder: Offer.shown_to?(@map, Current.user), timeEntries: TimeEntry.tab_for?(@map, Current.user) },
            canEdit: @map.editable_by?(Current.user),
            canUpgrade: @map.billing_user == Current.user
          }
        end
        format.json { render json: GardenDiagnosis.new(@map, include_networks: @map.editable_by?(Current.user)) }
      end
    end
  end
end

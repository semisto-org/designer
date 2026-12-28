# « Informations », a view of the project (« Carte ▾ » and the tabs of the
# full pages): where the place is, how to get there and who carries the
# project, with their contacts for the people who work on the map
# (see MapInfo). Every role on the map reads it; it is never public.
module Maps
  class InfosController < ApplicationController
    include MapScoped

    before_action :set_map

    def show
      render inertia: "maps/infos/show", props: {
        map: { id: @map.id, name: @map.name, role: @role, teamId: @map.organization_id,
               offerBuilder: Offer.shown_to?(@map, Current.user), timeEntries: TimeEntry.tab_for?(@map, Current.user) },
        info: MapInfo.new(@map, editor: editor?).as_inertia,
        canEdit: editor?,
        # Only its owner renames a map (MapsController#update), here since the
        # editor's header stopped carrying the name (Michael, 2026-12-14).
        canRename: @role == "owner" && !@map.read_only_by_plan? && !@map.archived?
      }
    end

    private
      # Phones and e-mails are read by the people who write the project
      # sheet, as on the sheet itself.
      def editor? = %w[owner editor].include?(@role)
  end
end

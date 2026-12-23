# The field labels of a map's plants: four A6 cards per A4 sheet, to cut,
# laminate and tie to each plant. Everyone on the map may print them (the
# labels carry no price). `ids`: the plants ticked in the palette, separated
# by commas; without it, every plant of the project.
module Maps
  class PlantLabelsController < ApplicationController
    include MapScoped

    before_action :set_map

    def show
      labels = PlantLabels.new(@map, base_url: request.base_url, ids:)
      respond_to do |format|
        format.html do
          render inertia: "maps/plant_labels/show", props: labels.as_json.merge(
            map: { id: @map.id, name: @map.name },
            generatedOn: Date.current.iso8601
          )
        end
        format.json { render json: labels }
      end
    end

    private
      def ids
        return nil if params[:ids].blank?
        params[:ids].to_s.split(",").map(&:strip).grep(/\A\d+\z/).map(&:to_i).presence
      end
  end
end

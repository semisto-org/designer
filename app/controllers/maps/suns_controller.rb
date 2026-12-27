# JSON for the "Soleil" panel of the map editor: the horizon of the terrain,
# the sun's paths through the seasons and the hours of direct sun month by
# month (Sun::MapReport), and each plant's own sun (Sun::PlantSun). Open to every role and every plan.
module Maps
  class SunsController < ApplicationController
    include MapScoped

    before_action :set_map

    def show
      render json: Sun::MapReport.new(@map).as_json
    end

    # A plant's hours of direct sun, today and as the garden grows (Sun::PlantSun).
    def plant
      feature = @map.features.find(params.require(:feature_id))
      render json: { sun: Sun::PlantSun.around(@map, feature).for(feature)&.then { camelize(_1) } }
    end

    private
      def camelize(value)
        case value
        when Hash then value.to_h { |key, item| [ key.to_s.camelize(:lower), camelize(item) ] }
        when Array then value.map { camelize(_1) }
        else value
        end
      end
  end
end

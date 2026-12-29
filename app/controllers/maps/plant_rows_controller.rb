# A row drawn in the 3D view: its plants in one request, planted, taken back
# and put back together (PlantRow). The same rights as a plant set alone
# (Maps::FeaturesController).
module Maps
  class PlantRowsController < ApplicationController
    include MapScoped

    before_action :set_map
    before_action :require_editor!

    rescue_from(ActiveRecord::RecordInvalid) { |error| render_errors error.record }
    rescue_from(PlantRow::Gone) { head :not_found }
    rescue_from(PlantRow::TooLong) do
      render json: { message: t("plant_feature.row_too_long", count: PlantRow::LIMIT) }, status: :unprocessable_entity
    end

    def create
      asked = params.require(:row)
      plants = row.plant!(token: asked.require(:token).to_s.first(80), positions:,
        properties: asked.permit(properties: {}).fetch(:properties, {}).to_h, variant_id: asked[:variant_id].presence)
      render json: { features: plants.map(&:as_geojson) }, status: :created
    end

    def destroy
      row.trash!(ids)
      head :no_content
    end

    def restore
      render json: { features: row.restore!(ids).map(&:as_geojson) }
    end

    private
      def row = PlantRow.new(map: @map, user: Current.user)

      # [[longitude, latitude], …]
      def positions
        params[:row].require(:positions).map { |lng, lat| [ Float(lng), Float(lat) ] }
      rescue TypeError, ArgumentError, NoMethodError
        raise ActionController::BadRequest, "positions"
      end

      def ids = Array(params.require(:ids))
  end
end

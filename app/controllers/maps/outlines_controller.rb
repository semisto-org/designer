# The outline of the terrain, drawn on the relief itself (relief/start):
# around it with the hand or corner by corner (PATCH), a parcel at a time
# (POST …/outline/parcel, where the region has a cadastre). GET says where
# it stands after someone else changed it.
#
# Part of the new way of drawing in 3D: for the admins who may try it. The
# 2D map keeps its own ways (MapsController#update, Maps::ParcelsController).
module Maps
  class OutlinesController < ApplicationController
    include MapScoped
    include TriesStrokeHand

    before_action :require_stroke_hand!
    before_action :set_map
    before_action :require_editor!
    rate_limit to: 90, within: 1.minute, by: -> { Current.user&.id }, only: :parcel,
      with: -> { render json: { message: t("map_data.identify.rate_limited") }, status: :too_many_requests }

    rescue_from(Boundaries::Outline::Error) { |error| render json: { message: error.message }, status: :unprocessable_entity }
    rescue_from(Boundaries::Outline::Clash) { |error| render json: { message: error.message, **state }, status: :conflict }

    def show
      render json: state
    end

    # { outline: { boundary: GeoJSON | null, parcels: [], was: seal } }
    def update
      sent = params.require(:outline)
      boundary = sent[:boundary]
      outline.draw(boundary.respond_to?(:to_unsafe_h) ? boundary.to_unsafe_h : nil, was: sent[:was], parcels: sent.permit(parcels: [])[:parcels])
      render json: state
    end

    def parcel
      lng, lat = Float(params[:lng], exception: false), Float(params[:lat], exception: false)
      return render(json: { message: t("map_data.identify.invalid") }, status: :unprocessable_entity) unless lng && lat

      touched = outline(cadastre: Providers::Cadastre.for(@map.region)).touch(lng, lat, was: params[:was])
      render json: { **state, parcel: touched.parcel.as_json, added: touched.added }
    end

    private
      def outline(cadastre: nil) = Boundaries::Outline.new(@map, cadastre:)

      def state
        map = @map.reload
        { map: map.as_inertia(Current.user), seal: Boundaries::Outline.new(map).seal }
      end
  end
end

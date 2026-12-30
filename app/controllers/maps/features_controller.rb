# JSON API used by the map editor: features are GeoJSON Features.
module Maps
  class FeaturesController < ApplicationController
    include MapScoped

    before_action :set_map
    before_action :require_editor!, except: :index
    before_action :set_feature, only: %i[update destroy]

    def index
      scope = @map.features.where.not(status: "rejected")
      scope = scope.where(layer: params[:layer]) if params[:layer].present?
      render json: { type: "FeatureCollection", features: scope.map(&:as_geojson) }
    end

    def create
      feature = @map.features.new(feature_params.merge(created_by: Current.user, updated_by: Current.user))
      if planting_from_the_land(feature).save
        # A note taken on a visit with the phone: the visit begins with it.
        SiteVisit.for_note!(feature, by: Current.user)
        # A new swale, pond or mound: go and see it under the next heavy rain.
        rain_check = Earthworks::RainCheck.add!(feature, by: Current.user)
        json = feature.as_geojson
        json = json.merge(rainCheck: { taskId: rain_check.id, title: rain_check.title }) if rain_check
        render json:, status: :created
      else
        render_errors feature
      end
    end

    def update
      @feature.assign_attributes(update_params.merge(updated_by: Current.user))
      if planting_from_the_land(@feature, params.dig(:feature, :palette)).save
        # A renumbered plant that swapped numbers sends the other plant too.
        swapped = @feature.swapped_with
        render json: swapped ? @feature.as_geojson.merge(swapped: swapped.as_geojson) : @feature.as_geojson
      else
        render_errors @feature
      end
    rescue ActiveRecord::StaleObjectError
      @feature.reload
      render json: { message: t("maps.errors.stale"), feature: @feature.as_geojson, updatedBy: @feature.updated_by&.name }, status: :conflict
    end

    # To the trash: « Annuler » brings it back (restore) for MapFeature::Trash::KEEP_FOR.
    def destroy
      MapFeature.transaction do
        Earthworks::RainCheck.withdraw!(@feature, by: Current.user)
        @feature.trash!(by: Current.user)
      end
      head :no_content
    end

    def restore
      feature = @map.features.trashed.find(params[:id])
      MapFeature.transaction do
        feature.restore!(by: Current.user)
        Earthworks::RainCheck.bring_back!(feature)
      end
      render json: feature.as_geojson
    end

    private
      # The phone's « Planter » sends `palette` with a plant: it joins the
      # palette, with the cultivar named on the nursery label. On an update
      # (the label read again on the land: another cultivar, another species)
      # it comes inside `feature`.
      def planting_from_the_land(feature, palette = params[:palette])
        return feature unless palette.respond_to?(:permit)
        FieldPlanting.new(map: @map, feature:, user: Current.user, **palette.permit(:variety_name, :size).to_h.symbolize_keys)
      end

      def set_feature
        @feature = @map.features.find(params[:id])
      end

      def feature_params
        raw = params.require(:feature)
        permitted = raw.permit(:layer, :kind, :name, :notes, :status, :lock_version, :swap_number, :variant_id, properties: {}, style: {}, tags: [])
        permitted[:geometry] = raw[:geometry].to_unsafe_h if raw[:geometry].present?
        permitted
      end

      # properties_patch (the phone app) changes only the keys it names, so an
      # edit made offline never overwrites what changed on the website since.
      def update_params
        permitted = feature_params
        # Free keys, like properties: {} above (the jsonb holds any property).
        patch = params.dig(:feature, :properties_patch)
        return permitted unless patch.respond_to?(:to_unsafe_h)
        permitted.merge(properties: (permitted[:properties] || @feature.properties).to_h.merge(patch.to_unsafe_h))
      end
  end
end

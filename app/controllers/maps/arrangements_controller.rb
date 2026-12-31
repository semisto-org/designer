# A gesture on the land of the 3D view that touches several elements at once,
# or takes one back exactly as it was: one request, all of it or none
# (Arrangement). The same rights as an element saved alone
# (Maps::FeaturesController).
module Maps
  class ArrangementsController < ApplicationController
    include MapScoped

    before_action :set_map
    before_action :require_editor!

    rescue_from(ActiveRecord::RecordInvalid) { |error| render_errors error.record }
    rescue_from(Arrangement::Unreadable) { head :bad_request }
    rescue_from(Arrangement::TooMany) do
      render json: { message: t("arrangements.too_many", count: Arrangement::LIMIT) }, status: :unprocessable_entity
    end
    rescue_from(Arrangement::Conflict) do |conflict|
      render json: { message: t("maps.errors.stale"), conflicts: conflict.elements }, status: :conflict
    end

    def create
      asked = params.require(:arrangement)
      result = Arrangement.new(map: @map, user: Current.user).apply!(token: asked.require(:token).to_s.first(80), changes: changes(asked))
      render json: { features: result.features.map { Arrangement.told(_1) }, removed: result.removed, keys: result.keys }
    end

    private
      # Free keys inside: geometry and properties are jsonb, the columns are chosen by Arrangement.
      def changes(asked)
        list = asked[:changes]
        raise Arrangement::Unreadable unless list.is_a?(Array) && list.all? { |change| change.respond_to?(:to_unsafe_h) }
        list.map(&:to_unsafe_h)
      end
  end
end

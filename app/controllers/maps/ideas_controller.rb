# Two ideas for one land, side by side in the 3D view (relief/ideas): GET
# says what each idea asks to buy, POST starts another from the one looked
# at. The ideas themselves are the map's variants (MapVariant).
#
# Part of the new way of drawing in 3D: for the admins who may try it. The
# 2D map keeps its own way (Maps::VariantsController).
module Maps
  class IdeasController < ApplicationController
    include MapScoped
    include TriesStrokeHand

    before_action :require_stroke_hand!
    before_action :set_map
    before_action :require_editor!

    rescue_from(ActiveRecord::RecordInvalid) { |error| render json: { message: error.record.errors.full_messages.to_sentence }, status: :unprocessable_entity }

    def show
      render json: { needs: @map.variants.to_h { |idea| [ idea.id, Ideas::Needs.new(@map, idea).as_json ] } }
    end

    def create
      idea = Ideas::Start.new(map: @map, by: Current.user).call(from: params[:from])
      render json: { variants: @map.variants.reload.includes(:created_by).as_json, id: idea.id, features: idea.features.order(:id).map(&:as_geojson) }, status: :created
    end
  end
end

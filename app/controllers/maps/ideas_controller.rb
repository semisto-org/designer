# Two ideas for one land, side by side in the 3D view (relief/ideas): GET
# says what each idea asks to buy, which elements are the same thing in
# several of them (`origins`: a copy, and the first it was made from: told
# nowhere else) and what is already noted to go and see; POST does one step
# to an idea itself (Ideas::Step). `thrown`: those that can still be taken
# back; `outside`: one more thing to go and see (Ideas::Outside). The ideas
# themselves are the map's variants (MapVariant).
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
    rescue_from(Ideas::Step::Refused) { |error| render json: { message: error.message }, status: :unprocessable_entity }
    rescue_from(Ideas::Step::Unreadable, Ideas::Outside::Unreadable) { head :bad_request }

    def show
      render json: { needs: @map.variants.to_h { |idea| [ idea.id, Ideas::Needs.new(@map, idea).as_json ] }, origins:, outside: Ideas::Outside.of(@map) }
    end

    def thrown
      render json: { thrown: @map.variants.offered.map { |idea| { id: idea.id, name: idea.name, thrownAt: idea.deleted_at.iso8601, until: (idea.deleted_at + MapVariant::KEEP_FOR).iso8601 } } }
    end

    def create
      step = params.require(:step)
      act = step.permit(:do, :id, :plan, :from, :name, :own, :retained, :was).to_h
      result = Ideas::Step.new(map: @map, user: Current.user).call(token: step[:token].to_s.first(80), act:)
      render json: {
        features: result.features.map(&:as_geojson), removed: result.removed, idea: { id: result.idea, plan: result.plan, retained: result.retained },
        variants: @map.variants.reload.includes(:created_by).as_json, origins: origins(result.features.map(&:id))
      }, status: :created
    end

    # { outside: { question, title, notes, feature_ids } }
    def outside
      asked = params.require(:outside).permit(:question, :title, :notes, feature_ids: [])
      noted = Ideas::Outside.note!(@map, by: Current.user, question: asked[:question].to_s, title: asked[:title], notes: asked[:notes], feature_ids: asked[:feature_ids] || [])
      render json: { noted: }, status: noted.created ? :created : :ok
    end

    private
      def origins(ids = nil)
        copies = @map.features.where.not(variant_id: nil).where.not(origin_id: nil)
        (ids ? copies.where(id: ids) : copies.active).pluck(:id, :origin_id).to_h
      end
  end
end

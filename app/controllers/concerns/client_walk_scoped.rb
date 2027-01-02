# The team's side of « La balade » (ClientWalk): part of the new way of
# working in 3D, for the admins who may try it, on the maps whose client
# channel they read.
module ClientWalkScoped
  extend ActiveSupport::Concern
  include ClientChannelScoped
  include TriesStrokeHand

  included do
    before_action :require_stroke_hand!
    before_action :require_editor!

    rescue_from(ClientWalk::Refused) { |error| render json: { message: error.message }, status: :unprocessable_entity }
    rescue_from(ClientWalk::Gone) { render json: { message: t("relief_walk.errors.gone"), walk: walk_json }, status: :conflict }
    rescue_from(ActiveRecord::RecordInvalid) { |error| render_errors(error.record) }
  end

  private
    # Once there is a walk it stays theirs to read and to take back, whatever became of the plan.
    def set_client_channel
      return head(:not_found) unless ClientChannel.shown_to?(Current.user, @map) || (@map.client_walk && @map.editable_by?(Current.user))
      @channel = ClientChannel.for(@map)
    end

    def walk = @walk ||= ClientWalk.for(@map)

    def walk_json = Walks::Desk.new(walk, @channel, Current.user).as_json
end

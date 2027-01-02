# What belongs to the new way of drawing in 3D (relief/stroke, relief/start)
# is for the admins who may try it: for anyone else it does not exist.
module TriesStrokeHand
  extend ActiveSupport::Concern

  private
    def require_stroke_hand!
      head :not_found unless Current.user&.admin?
    end
end

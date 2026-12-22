# « J'ai vu » on a risk of the « Risques extrêmes » panel, and back
# (MapRiskCheck): the editors of the map tick, everyone on it reads.
module Maps
  class RiskChecksController < ApplicationController
    include MapScoped

    before_action :set_map
    before_action :require_editor!

    def create
      check = @map.risk_checks.find_or_initialize_by(key: params.expect(:key))
      check.assign_attributes(user: Current.user, severity: params[:severity], feature_ids: Array(params[:feature_ids]).map(&:to_i), updated_at: Time.current)
      if check.save
        render json: { seen: check }, status: :created
      else
        render json: { message: check.errors.full_messages.to_sentence }, status: :unprocessable_entity
      end
    end

    def destroy
      @map.risk_checks.where(key: params.expect(:key)).delete_all
      head :no_content
    end
  end
end

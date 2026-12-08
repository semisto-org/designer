# The interventions of a map (MapIntervention): everyone on the map reads
# them; an editor starts one (one under way per map), changes its title,
# people or notes, and closes it, which files its report in the documents.
module Maps
  class InterventionsController < ApplicationController
    include MapScoped

    before_action :set_map
    before_action :require_editor!, except: :index
    before_action :set_intervention, only: %i[update close]

    def index
      interventions = @map.interventions.includes(:started_by).to_a
      render json: {
        interventions: interventions.reverse.map(&:as_json),
        current: interventions.find(&:open?)&.as_json,
        participants: @map.participants.order(:id).map { { id: _1.id, name: _1.display_name } }
      }
    end

    def create
      if (current = @map.interventions.open.first)
        return render(json: { intervention: current.as_json }, status: :ok)
      end
      raw = params.fetch(:intervention, {}).permit(:title, :notes, person_ids: [])
      intervention = @map.interventions.create!(
        title: raw[:title].presence || MapIntervention.default_title(@map), notes: raw[:notes],
        person_ids: raw[:person_ids].presence || [ Current.user.id ], started_by: Current.user, started_at: Time.current
      )
      render json: { intervention: intervention.as_json }, status: :created
    rescue ActiveRecord::RecordInvalid => error
      render_errors error.record
    rescue ActiveRecord::RecordNotUnique
      render json: { intervention: @map.interventions.open.first&.as_json }, status: :ok
    end

    def update
      @intervention.update!(params.require(:intervention).permit(:title, :notes, person_ids: []))
      render json: { intervention: @intervention.as_json }
    rescue ActiveRecord::RecordInvalid => error
      render_errors error.record
    end

    def close
      notes = params.dig(:intervention, :notes)
      @intervention.close!(by: Current.user, notes:) if @intervention.open?
      render json: { intervention: @intervention.as_json,
                     documentUrl: @intervention.map_document && map_document_url(@map, @intervention.map_document) }
    rescue ActiveRecord::RecordInvalid => error
      render_errors error.record
    end

    private
      def set_intervention
        @intervention = @map.interventions.find(params[:id])
      end
  end
end

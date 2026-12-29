# « Répartir en étapes », from « Ce samedi » (FieldDay::Phasing): the phases
# as they would be (show), kept when the person says so (create), and taken
# back with what `create` answered (destroy). Editors only.
module Maps
  class PhasingsController < ApplicationController
    include MapScoped

    before_action :set_map
    before_action :require_editor!

    def show
      render json: { phasing: }
    end

    def create
      made = phasing.keep!(params[:seen])
      render json: { made:, board: FieldDay::Board.new(@map.reload) }, status: :created
    rescue FieldDay::Phasing::Changed => error
      @phasing = nil
      render json: { message: error.message, phasing: }, status: :conflict
    rescue ActiveRecord::RecordInvalid => error
      render_errors error.record
    end

    def destroy
      phasing.take_back!(params.fetch(:made, {}).permit(phases: [], taken: {}, tasks: %i[id from to]))
      render json: { board: FieldDay::Board.new(@map.reload) }
    rescue FieldDay::Phasing::Changed => error
      render json: { message: error.message, board: FieldDay::Board.new(@map.reload) }, status: :conflict
    end

    private
      def phasing = @phasing ||= FieldDay::Phasing.new(@map, by: Current.user)
  end
end

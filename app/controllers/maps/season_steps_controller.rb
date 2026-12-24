# The season steps of one map (SeasonSteps), drawn, moved and stretched on
# the frieze of its « Tâches » page. Editors only. Answers with the step and
# the whole task board (TaskBoard), since a step is a task of its season
# list.
module Maps
  class SeasonStepsController < ApplicationController
    include MapScoped

    before_action :set_map
    before_action :require_editor!
    before_action :set_step, only: %i[update destroy]

    # « À facturer à la fin », for the step's dialog: the amount set and what
    # is left to invoice (SeasonSteps::Invoicing). Read apart from the steps,
    # so that no page carries money to someone who should not see it.
    def invoicing
      return render(json: { available: false }) unless SeasonSteps::Invoicing.for?(@map, Current.user)
      step = @map.tasks.steps.find(params[:step_id]) if params[:step_id].present?
      render json: { available: true, **SeasonSteps::Invoicing.new(@map, step:).as_json }
    end

    def create
      task = SeasonSteps.create!(@map, step_params, by: Current.user)
      render json: { step: SeasonSteps.json(task), board: TaskBoard.new(@map) }, status: :created
    rescue ActiveRecord::RecordInvalid => e
      render json: { message: e.record.errors.full_messages.to_sentence }, status: :unprocessable_entity
    end

    def update
      @step.update!(step_params)
      render json: { step: SeasonSteps.json(@step), board: TaskBoard.new(@map) }
    rescue ActiveRecord::RecordInvalid => e
      render json: { message: e.record.errors.full_messages.to_sentence }, status: :unprocessable_entity
    end

    def destroy
      @step.destroy!
      render json: { board: TaskBoard.new(@map) }
    end

    private
      def set_step
        @step = @map.tasks.steps.find(params[:id])
      end

      def step_params
        params.require(:step).permit(*SeasonSteps.permitted(@map, Current.user))
      end
  end
end

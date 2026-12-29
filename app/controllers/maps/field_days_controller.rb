# « Ce samedi » (relief/fieldDay): what to do first on this land, this
# season (FieldDay::Board). Everyone on the map reads it. An editor adds a
# task about one element from there: a doubt to go and look at, or a line of
# their own, in the list « À voir sur place »; ticking, dating and giving
# tasks stays with Maps::TasksController.
module Maps
  class FieldDaysController < ApplicationController
    include MapScoped

    before_action :set_map
    before_action :require_editor!, only: :create

    def show
      render json: { board: FieldDay::Board.new(@map) }
    end

    def create
      asked = params.require(:task).permit(:title, :due_on, :doubt, :act, feature_ids: [])
      features = @map.features.active.where(id: Array(asked[:feature_ids]).map(&:to_i).first(Task::MAX_FEATURES)).to_a
      task =
        if asked[:doubt].present?
          FieldDay::Take.new(FieldDay::Staking.for(@map, ids: features.map(&:id)), by: Current.user).ask!(asked[:doubt])
        else
          TaskList.field!(@map, by: Current.user).tasks.create!(map: @map, created_by: Current.user, features:, title: asked[:title], due_on: asked[:due_on], key: FieldDay::Phasing.task_key(asked[:act]))
        end
      render json: { task: task.as_json, board: FieldDay::Board.new(@map) }, status: :created
    rescue FieldDay::Error => error
      render json: { message: error.message }, status: :unprocessable_content
    rescue ActiveRecord::RecordInvalid => error
      render_errors error.record
    end
  end
end

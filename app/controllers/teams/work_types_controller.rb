# /teams/:id/work_types — the team's own « types de travail » for noted
# hours (WorkType), next to the eight every team shares. An admin adds one,
# renames it, archives it (no longer offered, kept on the hours that carry
# it) or offers it again; nothing is ever deleted. Answers with the team's
# list, as the team page shows it.
module Teams
  class WorkTypesController < ApplicationController
    include TeamScoped

    before_action :set_team
    before_action :require_team_admin!

    def create
      type = @team.work_types.create!(name: params.require(:work_type)[:name])
      render json: { workTypes: list, workType: type.as_json }, status: :created
    rescue ActiveRecord::RecordInvalid => e
      render json: { message: e.record.errors.full_messages.to_sentence }, status: :unprocessable_entity
    end

    def update
      type = @team.work_types.find(params[:id])
      attrs = params.require(:work_type).permit(:name, :archived)
      type.name = attrs[:name] if attrs.key?(:name)
      type.archived_at = ActiveModel::Type::Boolean.new.cast(attrs[:archived]) ? (type.archived_at || Time.current) : nil if attrs.key?(:archived)
      type.save!
      render json: { workTypes: list, workType: type.as_json }
    rescue ActiveRecord::RecordInvalid => e
      render json: { message: e.record.errors.full_messages.to_sentence }, status: :unprocessable_entity
    end

    private
      def list = @team.work_types.ordered.map(&:as_json)
  end
end

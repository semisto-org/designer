# The team's channels (TeamChannel): any member creates one, for the whole
# team or for some people; who made it or a team admin renames it and
# changes its people.
class TeamChannelsController < ApplicationController
  include TeamScoped
  include TeamChannelScoped

  before_action :set_team, only: :create
  before_action :set_channel, only: :update
  before_action :require_open_channel!, :require_channel_manager!, only: :update

  def create
    return render(json: { message: t("messages.errors.plan"), code: "channel_plan" }, status: :forbidden) unless @team.channels_allowed?
    channel = @team.team_channels.new(name: channel_params[:name], restricted: restricted?, created_by: Current.user)
    TeamChannel.transaction do
      channel.save!
      channel.set_people!(channel_params[:member_ids], by: Current.user) if channel.restricted?
    end
    render json: { id: channel.id, key: "channel:#{channel.id}", url: channel.path }, status: :created
  rescue ActiveRecord::RecordInvalid => error
    render_errors error.record
  end

  def update
    TeamChannel.transaction do
      @channel.name = channel_params[:name] if channel_params.key?(:name)
      @channel.restricted = restricted? if channel_params.key?(:restricted)
      @channel.save!
      @channel.set_people!(channel_params[:member_ids], by: Current.user) if @channel.restricted? && channel_params.key?(:member_ids)
      @channel.channel_members.delete_all unless @channel.restricted?
    end
    head :no_content
  rescue ActiveRecord::RecordInvalid => error
    render_errors error.record
  end

  private
    def channel_params = params.require(:channel).permit(:name, :restricted, member_ids: [])
    def restricted? = ActiveModel::Type::Boolean.new.cast(channel_params[:restricted]) || false
end

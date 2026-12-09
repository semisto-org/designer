# « Me prévenir du gel » on a map (FrostAlert): anyone who takes part in the
# map, readers included, asks for their own alert and chooses how many days
# before. Nobody sets it for someone else.
module Maps
  class FrostAlertsController < ApplicationController
    include MapScoped

    before_action :set_map

    def show
      render json: payload
    end

    def update
      alert = @map.frost_alerts.find_or_initialize_by(user: Current.user)
      alert.days_ahead = params[:days_ahead].presence&.to_i || alert.days_ahead || FrostAlert::DEFAULT_DAYS
      alert.save!
      render json: payload
    rescue ActiveRecord::RecordInvalid => error
      render json: { error: error.record.errors.full_messages.to_sentence }, status: :unprocessable_entity
    end

    def destroy
      @map.frost_alerts.where(user: Current.user).delete_all
      render json: payload
    end

    private
      def payload
        alert = @map.frost_alerts.find_by(user: Current.user)
        { alert: alert && { daysAhead: alert.days_ahead }, days: FrostAlert::DAYS.to_a, phones: Current.user.push_devices.count }
      end
  end
end

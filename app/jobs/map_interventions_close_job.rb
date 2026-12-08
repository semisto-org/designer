# At midnight, the interventions still under way close themselves
# (MapIntervention#close!, `auto_closed`): their report waits in the
# documents, to reread.
class MapInterventionsCloseJob < ApplicationJob
  queue_as :default

  def perform(now: Time.current)
    MapIntervention.open.where(started_at: ...now.beginning_of_day).includes(:map, :started_by).find_each do |intervention|
      ended = [ intervention.started_at.end_of_day, now ].min
      intervention.close!(by: nil, ended_at: ended, auto: true)
    rescue ActiveRecord::RecordInvalid => error
      Rails.error.report(error, handled: true)
    end
  end
end

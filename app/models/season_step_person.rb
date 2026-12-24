# Someone of the team planned on a season step, with the hours it should take
# them from start to end (SeasonSteps::Staffing). The team's own planning:
# never in what the map's viewers read.
class SeasonStepPerson < ApplicationRecord
  MAX_MINUTES = 2_000 * 60

  belongs_to :task
  belongs_to :user

  validates :minutes, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: MAX_MINUTES }
  validates :user_id, uniqueness: { scope: :task_id }
end

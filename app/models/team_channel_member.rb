# Someone let into a restricted channel of their team (TeamChannel).
class TeamChannelMember < ApplicationRecord
  belongs_to :team_channel
  belongs_to :user
  validates :user_id, uniqueness: { scope: :team_channel_id }
end

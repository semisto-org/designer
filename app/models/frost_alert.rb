# Someone asked to hear about a frost on one map, `days_ahead` days before
# (K01, Eric, December 2026). Climate::FrostAlerts sends it once per frost
# spell (`last_frost_on`), to the phone, else by e-mail.
class FrostAlert < ApplicationRecord
  DAYS = (1..7)
  DEFAULT_DAYS = 4

  belongs_to :user
  belongs_to :map

  validates :days_ahead, inclusion: { in: DAYS }
  validate :takes_part_in_the_map

  def as_json(*)
    { mapId: map_id, mapName: map.name, daysAhead: days_ahead }
  end

  private
    def takes_part_in_the_map
      errors.add(:map, :invalid) unless map&.role_for(user)
    end
end

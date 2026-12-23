# Someone went to look at a risk of the map (« J'ai vu », « Risques
# extrêmes » panel). One per risk (Risks::Assessment's stable `key`), shared
# by everyone on the map, and undone by deleting it.
#
# It remembers the risk as it was seen: when the risk grows (more elements
# named, or « à surveiller » become « à traiter »), it is to be looked at
# again, so nothing new hides behind an old tick (`covers?`).
class MapRiskCheck < ApplicationRecord
  KEY_FORMAT = /\A[a-z_]+(:[a-z0-9_-]+)+\z/
  MAX_FEATURES = 2000

  belongs_to :map
  belongs_to :user, optional: true

  validates :key, presence: true, length: { maximum: 120 }, format: KEY_FORMAT
  validates :severity, inclusion: { in: Risks::Assessment::SEVERITIES }
  validates :feature_ids, length: { maximum: MAX_FEATURES }

  def covers?(item)
    return false if item.severity == "high" && severity != "high"
    (item.feature_ids - feature_ids).empty?
  end

  def as_json(*)
    { at: updated_at.iso8601, by: user&.display_name }
  end
end

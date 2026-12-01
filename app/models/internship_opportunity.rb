# An internship a team offers on its public page (« Stagiaires »): a title,
# a period, what one learns there and, if the team wants, the team map where
# it happens. The page then shows the map's region and how far it is from the
# candidate, rounded so the place cannot be pinned down; never the map's
# name, its address or its client.
class InternshipOpportunity < ApplicationRecord
  TITLE_MAX_LENGTH = 120
  PERIOD_MAX_LENGTH = 120
  DESCRIPTION_MAX_LENGTH = 2000

  belongs_to :organization
  belongs_to :map, optional: true

  normalizes :title, :period, with: ->(v) { v.to_s.squish.presence }
  normalizes :description, with: ->(v) { v.to_s.strip.presence }
  validates :title, presence: true, length: { maximum: TITLE_MAX_LENGTH }
  validates :period, length: { maximum: PERIOD_MAX_LENGTH }
  validates :description, length: { maximum: DESCRIPTION_MAX_LENGTH }
  validate :map_of_the_team

  scope :active, -> { where(active: true) }
  scope :ordered, -> { order(:position, :id) }

  # Where the internship happens, as much as a stranger may know of it.
  def place_json(from: nil)
    return nil unless map
    center = map.center
    distance = from && center && Internships::Distance.rounded_km(from, [ center.x, center.y ])
    { region: map.region&.name, distanceKm: distance }.compact
  end

  def as_public_json(from: nil)
    { id:, title:, period:, description:, place: place_json(from:) }
  end

  def as_team_json
    { id:, title:, period:, description:, active:, mapId: map_id, mapName: map&.name }
  end

  private
    def map_of_the_team
      errors.add(:map, :invalid) if map && map.organization_id != organization_id
    end
end

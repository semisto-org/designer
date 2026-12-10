# One framed view of a map's « Jeu de plans » (Eric, 2026-12-09): a sheet
# of the set, with its own title, centre, scale and paper. A view narrowed
# to a zone or patch (`zone`) numbers and lists only the plants inside it.
# The PDF is drawn in the browser (map/drawing/planSet.ts); the views are
# kept on the map so the set can be printed again after the design changes,
# and read by the person's AI (MCP get_map).
class MapPrintView < ApplicationRecord
  MAX_PER_MAP = 30
  PAPERS = %w[A4 A3].freeze
  ORIENTATIONS = %w[portrait landscape].freeze
  # The drawn areas a view can be narrowed to (map/drawing/plantList AREA_KINDS).
  ZONE_KINDS = %w[zone bubble patch].freeze

  belongs_to :map, touch: true
  belongs_to :zone, class_name: "MapFeature", foreign_key: :zone_feature_id, optional: true
  belongs_to :created_by, class_name: "User", optional: true

  validates :title, presence: true, length: { maximum: 120 }
  validates :scale, numericality: { only_integer: true, greater_than_or_equal_to: 10, less_than_or_equal_to: 100_000 }
  validates :paper, inclusion: { in: PAPERS }
  validates :orientation, inclusion: { in: ORIENTATIONS }
  validates :longitude, numericality: { greater_than_or_equal_to: -180, less_than_or_equal_to: 180 }
  validates :latitude, numericality: { greater_than_or_equal_to: -85, less_than_or_equal_to: 85 }
  validate :zone_on_this_map
  validate :within_limit, on: :create

  scope :ordered, -> { order(:position, :id) }

  before_create { self.position = (map.print_views.maximum(:position) || -1) + 1 }

  def center = [ longitude, latitude ]

  def as_json(*)
    {
      id:, title:, scale:, paper:, orientation:, center:, position:,
      zoneId: zone_feature_id, zoneName: zone&.name.presence
    }
  end

  private

  def zone_on_this_map
    return if zone.nil?
    errors.add(:zone, :invalid) unless zone.map_id == map_id && ZONE_KINDS.include?(zone.kind) && zone.geometry&.geometry_type.to_s.include?("Polygon")
  end

  def within_limit
    errors.add(:base, :too_many, count: MAX_PER_MAP) if map && map.print_views.count >= MAX_PER_MAP
  end
end

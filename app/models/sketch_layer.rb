# A named sheet of freehand ink on a map (« Calques de croquis »). The
# strokes themselves are `notes/sketch` features that carry the layer's id
# in `properties.sketch_layer_id`, so phases, variants, the live sync and
# the MCP read them like any other feature. Everyone on the map sees the
# same layers, names and opacity; showing or hiding one is each viewer's
# own choice, in their browser, like the other « Calques ».
class SketchLayer < ApplicationRecord
  include MapActivity
  map_activity :sketches

  NAME_MAX = 60
  OPACITY_RANGE = (0.1..1.0).freeze

  belongs_to :map
  belongs_to :created_by, class_name: "User", optional: true

  normalizes :name, with: ->(name) { name.squish }

  before_validation :assign_position, on: :create
  before_destroy :erase_strokes

  validates :name, presence: true, length: { maximum: NAME_MAX }
  validates :opacity, numericality: { in: OPACITY_RANGE }

  scope :ordered, -> { order(:position, :id) }

  # The sketches drawn on this layer.
  def strokes = map.features.where(kind: "sketch").where("properties ->> 'sketch_layer_id' = ?", id.to_s)

  def as_inertia(counts = nil)
    { id:, name:, position:, opacity:, createdById: created_by_id, sketches: counts ? counts.fetch(id, 0) : strokes.count }
  end

  # { layer id => number of sketches }, in one query.
  def self.sketch_counts(map)
    map.features.where(kind: "sketch").where("properties ? 'sketch_layer_id'")
      .group(Arel.sql("(properties ->> 'sketch_layer_id')::bigint")).count
  end

  private
    def assign_position
      self.position = (map&.sketch_layers&.maximum(:position) || -1) + 1 if map && position.to_i.zero?
    end

    # A layer taken away takes its ink with it (the editor asks first).
    def erase_strokes
      strokes.find_each(&:destroy!)
    end
end

# A variant of a map's project (« Projet 1 », « Projet 2 »). What is still a
# project on the map belongs either to every variant (no variant) or to
# exactly one; what is on the ground belongs to none. One variant is
# retained: it is the project the palette, the quantities, the offer, the
# implementation plan and the public map count (`MapFeature.in_design`).
# The others stay on the map and in its 3D view, to look at, compare, draw
# in, print and present.
class MapVariant < ApplicationRecord
  include Thrown
  # A comparison open in the 3D view follows what teammates do to the ideas.
  include MapActivity

  map_activity :variants

  MAX_PER_MAP = 10

  belongs_to :map, touch: true
  # Who started it: several designers sketch the same place, each in a
  # variant of their own (« Esquisse de Julie »), before a common one.
  belongs_to :created_by, class_name: "User", optional: true
  has_many :features, class_name: "MapFeature", foreign_key: :variant_id, inverse_of: :variant, dependent: :nullify

  validates :name, presence: true, length: { maximum: 60 }
  validates :notes, length: { maximum: 4_000 }
  validate :within_limit, on: :create

  scope :ordered, -> { order(:position, :id) }
  scope :retained, -> { where(retained: true) }

  before_create :place_last
  # The first variant of a map is the retained one: the project was retained before there were two.
  before_create { self.retained = true unless map.variants.retained.exists? }
  # Its own elements go to the map's trash with it (⌘Z-able for 30 days, as a deleted element).
  before_destroy :trash_features, prepend: true
  # A map that keeps variants always retains one.
  after_destroy :retain_another, if: :retained?

  # The key two names are compared on: case and edge spaces do not count,
  # accents do (« Jardin-forêt » is not « Jardin-foret »).
  def self.name_key(value) = value.to_s.unicode_normalize(:nfc).strip.downcase

  # The variant of the map that already carries this name, if any: a tag
  # named like it fills it instead of making a second one.
  def self.named(map, name)
    key = name_key(name)
    return if key.empty?
    map.variants.ordered.detect { |variant| name_key(variant.name) == key }
  end

  # The common planned elements carrying this tag (any case, edge spaces
  # aside) become this variant's own. Elements on the ground stay common,
  # elements already in another variant stay there; the ones this variant
  # owns already are kept. Returns the moved elements.
  def take_tagged!(tag, by: nil)
    key = self.class.name_key(tag)
    # Compared in Ruby: the database's lower() may ignore accented capitals.
    candidates = map.features.active.planned.where(variant_id: nil).where("cardinality(map_features.tags) > 0").order(:id).to_a
    moved = candidates.select { |feature| Array(feature.tags).any? { self.class.name_key(_1) == key } }
    transaction { moved.each { |feature| feature.update!(variant: self, updated_by: by) } }
    moved
  end

  # Takes the tag off these elements of the variant: once they are in a
  # variant of the same name, the tag says it twice. Returns the changed ones.
  def untag!(tag, feature_ids:, by: nil)
    key = self.class.name_key(tag)
    changed = features.active.where(id: feature_ids).order(:id).to_a.select { |feature| Array(feature.tags).any? { self.class.name_key(_1) == key } }
    transaction do
      changed.each { |feature| feature.update!(tags: feature.tags.reject { self.class.name_key(_1) == key }, updated_by: by) }
    end
    changed
  end

  # Makes this variant the project counted everywhere.
  def retain!
    return if retained?
    transaction do
      map.variants.retained.where.not(id:).update_all(retained: false, updated_at: Time.current)
      update!(retained: true)
    end
  end

  # A new variant with a copy of this one's own elements (the common project
  # is shared already): the designer's way to try another idea.
  def duplicate!(name:, by: nil)
    transaction do
      copy = map.variants.create!(name:, notes:, created_by: by)
      features.where(status: "active").order(:id).find_each { |feature| self.class.copy_feature!(feature, into: copy, by:) }
      copy
    end
  end

  # A copy of one element in another variant, or in the common project
  # (`into` nil): an idea taken from a teammate's sketch into the shared
  # one, while their sketch keeps it. An end of a ditch that was tied to
  # nothing stays so: read again, it would find the very ditch it copies.
  # The copy knows what it was made from (`origin_id`).
  def self.copy_feature!(feature, into:, by: nil)
    ends = feature.water_link? ? { "from_id" => nil, "to_id" => nil } : {}
    feature.map.features.create!(
      layer: feature.layer, kind: feature.kind, name: feature.name, notes: feature.notes,
      geometry: feature.geometry, style: feature.style, tags: feature.tags, source: "human",
      properties: ends.merge(feature.properties.except("number", "phase_id")), variant: into,
      origin_id: feature.first_origin_id, created_by: by, updated_by: by
    )
  end

  def as_json(*)
    { id:, name:, notes:, position:, retained: retained?, author: created_by&.display_name, authorId: created_by_id }
  end

  private
    def place_last
      self.position = (map.variants.unscope(:order).maximum(:position) || -1) + 1 if position.zero?
    end

    def within_limit
      errors.add(:base, :too_many, count: MAX_PER_MAP) if map && map.variants.count >= MAX_PER_MAP
    end

    def trash_features
      features.find_each { |feature| feature.trash! }
    end

    def retain_another = map.variants.ordered.first&.update!(retained: true)
end

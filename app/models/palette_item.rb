# A species (or one of its cultivars) chosen for a map: the strata it plays
# on this design, its role, notes and how many plants are aimed at.
#
# Strata, roles and the « one entry per species or cultivar » rule follow
# Terranova's PaletteItem / PaletteAddition.
class PaletteItem < ApplicationRecord
  STRATA = PlantVocabulary::STRATA
  ROLES = %w[food support pioneer hedge ornamental].freeze
  STATUSES = %w[active draft].freeze
  SOURCES = %w[human ai].freeze

  include MapActivity
  map_activity :palette

  belongs_to :map, touch: true
  belongs_to :species, class_name: "PlantSpecies", inverse_of: :palette_items
  belongs_to :variety, class_name: "PlantVariety", optional: true
  belongs_to :created_by, class_name: "User", optional: true

  validates :strata, inclusion: { in: STRATA }, allow_nil: true
  validates :role, inclusion: { in: ROLES }, allow_nil: true
  validates :target_count, numericality: { only_integer: true, greater_than: 0, less_than: 1_000_000 }, allow_nil: true
  validates :notes, length: { maximum: 2000 }
  validates :status, inclusion: { in: STATUSES }
  validates :source, inclusion: { in: SOURCES }
  validates :rationale, length: { maximum: 2000 }
  validates :unit_price, numericality: { greater_than_or_equal_to: 0, less_than: 100_000 }, allow_nil: true
  validates :supplier, length: { maximum: 120 }
  validates :size, length: { maximum: 60 }
  validates :species_id, uniqueness: { scope: :map_id, conditions: -> { where(variety_id: nil, variety_name: nil) } }, if: -> { variety_id.nil? && variety_name.nil? }
  validates :variety_name, length: { maximum: 120 }, absence: { if: :variety_id }
  validates :variety_id, uniqueness: { scope: :map_id }, allow_nil: true
  validate :variety_of_species

  scope :active, -> { where(status: "active") }
  scope :drafts, -> { where(status: "draft") }

  normalizes :strata, :role, with: ->(v) { v.presence }
  normalizes :supplier, :size, with: ->(v) { v.to_s.squish.presence }
  normalizes :variety_name, with: ->(v) { v.to_s.squish.delete_prefix("'").delete_suffix("'").squish.presence }

  before_create { self.position = (PaletteItem.where(map_id:).maximum(:position) || 0) + 1 if position.zero? }

  def draft? = status == "draft"

  def effective_strata = strata.presence || species.default_strata
  def key = [ species_id, variety_id ]

  def display_name
    return "#{species.common_name || species.latin_name} '#{variety_name}'" if variety_name
    variety ? (variety.common_name || "#{species.common_name || species.latin_name} '#{variety.name}'") : (species.common_name || species.latin_name)
  end

  def latin_name
    return "#{species.latin_name} '#{variety_name}'" if variety_name
    variety&.full_latin_name || species.latin_name
  end

  # Accepts a draft. A cultivar it names by name only enters the catalogue
  # now (the one already there by that name, accents and case aside, else a
  # new one); if the palette already has that cultivar, the draft goes.
  def activate!
    transaction do
      if variety_name
        self.variety = PlantVariety.find_or_create_named!(species, variety_name)
        self.variety_name = nil
        next destroy! if map.palette_items.where(variety_id: variety.id).where.not(id:).exists?
      end
      update!(status: "active")
    end
  end

  # The nursery's price and the supplier are the designer's purchase terms:
  # the people who only read the map (the client, the household) never get
  # them. `prices: false` leaves them out.
  INTERNAL_FIELDS = %i[unitPrice supplier].freeze

  def self.internal_for?(role) = %w[owner editor].include?(role.to_s)

  def as_json(options = nil)
    json = {
      id:, speciesId: species_id, varietyId: variety_id, strata:, effectiveStrata: effective_strata,
      role:, notes:, targetCount: target_count, unitPrice: unit_price&.to_f, supplier:, size:, position:, status:, source:, rationale:,
      name: display_name, latinName: latin_name, newVariety: variety_name.present?,
      species: species.summary_json, variety: variety&.summary_json
    }
    options.is_a?(Hash) && options[:prices] == false ? json.except(*INTERNAL_FIELDS) : json
  end

  private
    def variety_of_species
      errors.add(:variety, :invalid) if variety && variety.species_id != species_id
    end
end

# A botanical species: the heart of the catalogue. Values are stored in map
# units (metres, °C, months 1..12) and canonical vocabulary keys
# (PlantVocabulary); each one carries its provenance (FieldProvenance).
#
# Hardiness is normalised: `hardiness_zone` (USDA 1..13) and
# `min_temperature_c` (the coldest absolute minimum the plant survives).
# When only one is known, the other is derived from it.
class PlantSpecies < ApplicationRecord
  self.table_name = "plant_species"

  include FieldProvenance
  include CommonNamed

  # How it looks in the 3D view (PlantLook).
  LOOK_FACETS = PlantLook::TRAITS
  SINGLE_FACETS = [ *%i[plant_type strata foliage_type life_cycle growth_rate root_system fertility soil_richness crown_form], *LOOK_FACETS ].freeze
  LIST_FACETS = %i[exposures soil_moisture soil_types soil_ph edible_parts eco_services toxic_for].freeze
  # The edible parts a harvest is about (HarvestLog): fruit, nuts, seeds.
  FRUIT_PARTS = %w[fruit seed].freeze
  MONTH_FIELDS = %i[flowering_months fruiting_months harvest_months pruning_months].freeze
  SIZE_FIELDS = %i[height_min_m height_max_m spread_min_m spread_max_m].freeze
  RATING_FIELDS = %i[watering_need edible_rating medicinal_rating].freeze
  COUNTRY_FIELDS = %i[native_countries invasive_countries].freeze
  YEAR_FIELDS = %i[maturity_years production_start_year].freeze
  # What the tree needs of the place's climate (K02): winter cold to flower
  # (chill hours between 0 and 7.2 °C, Climate::ChillRisk) and summer warmth
  # to ripen (growing degree days, base 10 °C). A variety's own value wins.
  CLIMATE_NEED_FIELDS = %i[chill_hours growing_degree_days].freeze
  CHILL_HOURS = 0..3000
  DEGREE_DAYS = 0..6000

  provenanced_fields :common_names, :common_names_nl, *SINGLE_FACETS, *LIST_FACETS, *MONTH_FIELDS, *SIZE_FIELDS, *RATING_FIELDS,
                     *COUNTRY_FIELDS, *YEAR_FIELDS, *CLIMATE_NEED_FIELDS, :hardiness_zone, :min_temperature_c

  # Strata a plant plays by default, from its habit (a designer adjusts it
  # per map in the palette).
  STRATA_BY_PLANT_TYPE = {
    "tree" => "canopy", "shrub" => "shrub", "small-shrub" => "shrub", "herbaceous" => "herbaceous",
    "climber" => "vine", "ground-cover" => "ground_cover", "aquatic" => "aquatic"
  }.freeze

  # A species added from a map's palette waits for a catalogue reviewer:
  # « proposed », then « reviewed » (in the shared catalogue) or « rejected »
  # (kept for the maps that use it, never shown to anyone else).
  REVIEW_STATUSES = %w[proposed reviewed rejected].freeze

  belongs_to :genus, class_name: "PlantGenus", optional: true, inverse_of: :species
  belongs_to :proposed_by, class_name: "User", optional: true
  belongs_to :proposed_map, class_name: "Map", optional: true
  belongs_to :reviewed_by, class_name: "User", optional: true
  has_many :varieties, -> { order(Arel.sql("lower(plant_varieties.name)")) }, class_name: "PlantVariety",
           foreign_key: :species_id, inverse_of: :species, dependent: :destroy
  has_many :palette_items, foreign_key: :species_id, inverse_of: :species, dependent: :restrict_with_error
  has_many :observations, class_name: "PlantObservation", foreign_key: :species_id, inverse_of: :species, dependent: :nullify
  has_many :value_checks, class_name: "PlantValueCheck", foreign_key: :species_id, inverse_of: :species, dependent: :delete_all
  has_many :corrections, class_name: "PlantCorrection", foreign_key: :species_id, inverse_of: :species, dependent: :delete_all
  has_many :photos, -> { where(hidden: false).order(:position, :id) }, class_name: "PlantPhoto", foreign_key: :species_id,
           inverse_of: :species
  # With the ones a reviewer took off the sheet.
  has_many :all_photos, class_name: "PlantPhoto", foreign_key: :species_id, inverse_of: false, dependent: :destroy
  has_many :reviews, class_name: "PlantReview", foreign_key: :species_id, inverse_of: :species, dependent: :nullify

  normalizes :latin_name, with: ->(n) { n.to_s.squish.sub(/\A(\p{L})/) { $1.upcase } }
  normalizes :native_countries, :invasive_countries, with: ->(codes) { Array(codes).map { |c| c.to_s.upcase }.uniq.sort }

  validates :latin_name, presence: true, length: { maximum: 120 }, uniqueness: { case_sensitive: false }
  SINGLE_FACETS.each do |facet|
    keys = facet == :strata ? PlantVocabulary::STRATA : PlantVocabulary.keys(facet)
    validates facet, inclusion: { in: keys }, allow_nil: true
  end
  validate :list_facets_are_canonical
  validates :chill_hours, numericality: { only_integer: true, in: CHILL_HOURS }, allow_nil: true
  validates :growing_degree_days, numericality: { only_integer: true, in: DEGREE_DAYS }, allow_nil: true
  validate :months_are_valid
  validates(*SIZE_FIELDS, numericality: { greater_than: 0, less_than: 200 }, allow_nil: true)
  validates(*RATING_FIELDS, inclusion: { in: 1..5 }, allow_nil: true)
  validates :hardiness_zone, inclusion: { in: 1..13 }, allow_nil: true
  validates :min_temperature_c, numericality: { greater_than: -70, less_than: 25 }, allow_nil: true
  validates(*YEAR_FIELDS, numericality: { only_integer: true, greater_than: 0, less_than: 200 }, allow_nil: true)
  validate :countries_are_codes
  validates :review_status, inclusion: { in: REVIEW_STATUSES }

  before_validation :complete_hardiness
  before_validation :sort_months

  scope :reviewed, -> { where(review_status: "reviewed") }
  scope :proposed, -> { where(review_status: "proposed") }

  # What a person may see of the catalogue: the reviewed species, plus the
  # ones they proposed and the ones in the palette of a map they can open.
  # A catalogue reviewer sees everything.
  scope :visible_to, ->(user) {
    next reviewed unless user
    next all if user.can_review_catalogue?
    in_palettes = PaletteItem.where(map_id: user.openable_maps.select(:id)).select(:species_id)
    reviewed.or(where(proposed_by_id: user.id)).or(where(id: in_palettes))
  }

  scope :alphabetical, -> { order(Arel.sql("lower(plant_species.latin_name)")) }
  scope :with_card_data, -> { includes(:common_names) }
  scope :with_photos, -> { includes(photos: { image_attachment: { blob: { variant_records: { image_attachment: :blob } } } }) }

  # Latin name, common names, cultivar names: accents and case ignored. Every
  # word of the query must appear in one of them, so « belle-fleur »
  # finds 'Belle fleur double' and « pommier belle fleur » finds the apple
  # through its common name and its cultivar.
  scope :matching, ->(query) {
    words = search_words(query)
    next all if words.empty?
    words.inject(all) do |scope, word|
      pattern = "%#{sanitize_sql_like(word)}%"
      names = PlantCommonName.where(nameable_type: "PlantSpecies").where("unaccent(plant_common_names.name) ILIKE unaccent(?)", pattern).select(:nameable_id)
      variety_names = PlantCommonName.where(nameable_type: "PlantVariety").where("unaccent(plant_common_names.name) ILIKE unaccent(?)", pattern).select(:nameable_id)
      varieties = PlantVariety.where("unaccent(plant_varieties.name) ILIKE unaccent(?)", pattern).or(PlantVariety.where(id: variety_names)).select(:species_id)
      scope.where(
        "unaccent(plant_species.latin_name) ILIKE unaccent(:p) OR plant_species.id IN (#{names.to_sql}) OR plant_species.id IN (#{varieties.to_sql})",
        p: pattern
      )
    end
  }

  # The words of a search, split on spaces, hyphens and apostrophes; a lone
  # letter (the d of « d'Althan ») says nothing when other words are there.
  def self.search_words(query)
    words = query.to_s.squish.first(100).split(/[\s'’\-]+/).compact_blank.uniq
    long = words.select { |w| w.length > 1 }
    long.any? ? long.first(8) : words
  end

  # A name as typed by someone (« Tilleul », « Pinus nigra »), ready to compare.
  def self.normalize_name(text) = I18n.transliterate(text.to_s.squish).downcase

  # { normalized name => species id } for names typed freely: latin name or
  # French common name, without case or accents. Unknown names are left out.
  def self.ids_for_names(texts)
    names = texts.map { |text| normalize_name(text) }.reject(&:blank?).uniq
    return {} if names.empty?
    found = where("lower(unaccent(latin_name)) IN (?)", names).pluck(:latin_name, :id)
    found += PlantCommonName.where(nameable_type: "PlantSpecies", language: "fr")
                            .where("lower(unaccent(name)) IN (?)", names).pluck(:name, :nameable_id)
    found.each_with_object({}) { |(name, id), index| index[normalize_name(name)] ||= id }
  end

  def self.find_by_latin_name(latin_name)
    where("lower(latin_name) = ?", latin_name.to_s.squish.downcase).first
  end

  def self.default_strata_for(plant_type) = STRATA_BY_PLANT_TYPE[plant_type.to_s]

  def to_param = [ id, latin_name.parameterize ].join("-")

  def reviewed? = review_status == "reviewed"
  def proposed? = review_status == "proposed"

  def visible_to?(user) = self.class.visible_to(user).exists?(id)

  # Its Dutch names, as a field of its own: they have their own provenance.
  def common_names_nl = common_names.select { |n| n.language == "nl" }.map(&:name)

  def default_strata = strata.presence || self.class.default_strata_for(plant_type) || "shrub"

  def nitrogen_fixer? = eco_services.include?("nitrogen")
  def melliferous? = eco_services.include?("mellifere")
  def edible? = edible_rating.present? || edible_parts.any?
  def edible_fruit? = edible_parts.intersect?(FRUIT_PARTS)
  # Toxic to people, with no part known to be edible.
  def poisonous? = toxic_for.include?("humans") && !edible?

  # When there is something to pick. The sheet of an inedible plant may still
  # carry harvest months (alder buckthorn): they are not an invitation.
  def picking_months = edible? ? harvest_months : []
  def native_in?(country) = country.present? && native_countries.include?(country.to_s.upcase)
  def invasive_in?(country) = country.present? && invasive_countries.include?(country.to_s.upcase)
  def woody? = %w[tree shrub small-shrub climber].include?(plant_type)

  # The main photo with its credit (PlantPhoto#as_json), or nil.
  def photo_json = photos.first&.as_json

  # The silhouette the 3D view gives it (PlantCrownForm): its own, else the
  # usual one of its genus, flagged as indicative.
  def resolved_crown_form = PlantCrownForm.for(self)

  # Its look in 3D (PlantLook): { foliageTone: { value:, indicative: } … },
  # its own values or the usual ones of its genus, flagged as indicative.
  def resolved_look = PlantLook.for(self).transform_keys { |trait| trait.to_s.camelize(:lower).to_sym }

  # Adult crown and height (m), with the strata default when unknown.
  def adult_spread(strata = default_strata) = PlantGrowth.spread(strata:, species: self)
  def adult_height(strata = default_strata) = PlantGrowth.height(strata:, species: self)

  # Compact form for cards, the palette and the map overlay.
  def summary_json
    spread = adult_spread
    {
      id:, latinName: latin_name, commonName: common_name, slug: to_param,
      plantType: plant_type, strata: default_strata, foliageType: foliage_type,
      heightMaxM: height_max_m&.to_f, spreadMaxM: spread_max_m&.to_f,
      crownM: spread.metres, crownIndicative: spread.indicative?,
      hardinessZone: hardiness_zone, minTemperatureC: min_temperature_c&.to_f,
      exposures:, soilMoisture: soil_moisture, edibleParts: edible_parts, ecoServices: eco_services,
      edibleRating: edible_rating, nativeCountries: native_countries, invasiveCountries: invasive_countries,
      harvestMonths: harvest_months, reviewStatus: review_status
    }
  end

  # Everything the species sheet shows, with the provenance of each value.
  def sheet_json
    summary_json.merge(
      genus: genus&.latin_name,
      commonNames: common_names.select { |n| n.language == "fr" }.map(&:name),
      lifeCycle: life_cycle, growthRate: growth_rate, rootSystem: root_system, fertility:,
      crownForm: resolved_crown_form&.dig(:form), crownFormIndicative: resolved_crown_form&.dig(:indicative),
      look: resolved_look,
      heightMinM: height_min_m&.to_f, spreadMinM: spread_min_m&.to_f,
      soilTypes: soil_types, soilPh: soil_ph, soilRichness: soil_richness,
      wateringNeed: watering_need, medicinalRating: medicinal_rating,
      floweringMonths: flowering_months, fruitingMonths: fruiting_months, pruningMonths: pruning_months,
      toxicFor: toxic_for, maturityYears: maturity_years, productionStartYear: production_start_year,
      chillHours: chill_hours, growingDegreeDays: growing_degree_days,
      provenance: provenance_json,
      photo: photo_json,
      varieties: varieties.map(&:sheet_json)
    )
  end

  private
    def complete_hardiness
      if hardiness_zone.nil? && min_temperature_c.present?
        self.hardiness_zone = PlantVocabulary.zone_for_temperature(min_temperature_c)
      elsif min_temperature_c.nil? && hardiness_zone.present?
        self.min_temperature_c = PlantVocabulary.min_temperature_for_zone(hardiness_zone)
      end
    end

    def sort_months
      MONTH_FIELDS.each { |field| self[field] = Array(self[field]).map(&:to_i).uniq.sort }
    end

    def list_facets_are_canonical
      LIST_FACETS.each do |facet|
        unknown = Array(self[facet]) - PlantVocabulary.keys(facet)
        errors.add(facet, :inclusion) if unknown.any?
      end
    end

    def months_are_valid
      MONTH_FIELDS.each do |field|
        errors.add(field, :inclusion) unless Array(self[field]).all? { |m| m.is_a?(Integer) && m.between?(1, 12) }
      end
    end

    def countries_are_codes
      COUNTRY_FIELDS.each do |field|
        errors.add(field, :invalid) unless Array(self[field]).all? { |c| c.match?(/\A[A-Z]{2}\z/) }
      end
    end
end

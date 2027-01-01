# Plants and patches drawn on a map are MapFeatures of the "plants" layer:
#   - kind "plant": a Point, properties { species_id, variety_id, planted_on,
#     planted_on_precision, training } (pollard | coppice | chop_and_drop | espalier, optional: how a tree or a
#     bush is kept, left free when absent), with it kept_height and kept_width (m, optional: the
#     size pruning holds it to) and espalier_bearing (degrees from north, 0-179, optional: the
#     direction an espalier's wires run in), succession (support | productive, optional: what the
#     plant is for in the forest garden's succession, else its palette role says), support_until
#     (optional: the year after planting when a support plant gives way and is removed), and for
#     a grafted fruit tree graft_form
#     (standard | half_standard | bush), trunk_height (m), rootstock_vigor
#     (ROOTSTOCK_VIGORS) and rootstock (free text, « MM106 »), all optional; and what someone
#     measured on the tree itself: measured_height (m), crown_width (m), trunk_girth (cm, round
#     the trunk at 1.30 m) and measured_on (the day, today when not given), all optional; and for
#     a climber climbs_on (optional: the id of the element of the same map it climbs on, a
#     support, a tree, a wall… see ClimbingSupport);
#   - kind "patch": a Polygon whose composition lives in `patch_items`,
#     properties { exposure } (sun | partial-shade | shade, optional).
# A hedge, a windbreak or a hedge bank may say its species in `patch_items` too: they follow one another
# along its line (HedgePlants), and count in the palette like the others.
# A plant without species is allowed (drawn, never counted).
module PlantableFeature
  extend ActiveSupport::Concern

  PLANT = "plant"
  PATCH = "patch"
  # How a tree or a bush is kept when it is not left free: cut back to a head
  # on its trunk (« trogne »), to the ground (« cépée »), or hard every year
  # and left at its foot as mulch (« couper-déposer », a support plant), or
  # trained flat along wires or a wall (« palissé »).
  TRAININGS = %w[pollard coppice chop_and_drop espalier].freeze
  # The height and width (m) pruning holds a trained plant to: they replace
  # the usual ones of its training everywhere it is drawn.
  KEPT_KEYS = %w[kept_height kept_width].freeze
  # The strata a kept tree plays on the map once cut back (Michael, December
  # 2026): a pollard stays a small tree, a coppice grows again as a bush. Its
  # growth keeps its species' strata. Mirrors map/plants/trainedStrata.ts.
  TRAINED_STRATA = {
    "pollard" => { "canopy" => "sub_canopy" },
    "coppice" => { "canopy" => "shrub", "sub_canopy" => "shrub" }
  }.freeze
  KEPT_RANGE = (0.3..20.0)
  ESPALIER_BEARINGS = (0..179)
  # What a plant is for as the forest garden grows: a support plant (nitrogen
  # fixer, pioneer, biomass) builds the soil and shelters, then gives way to
  # the productive ones.
  SUCCESSIONS = %w[support productive].freeze
  # Palette roles whose plants are support plants unless their sheet says otherwise.
  SUPPORT_ROLES = %w[support pioneer].freeze
  SUPPORT_YEARS = (1..60)
  # A grafted fruit tree's form, named after its trunk: « haute-tige »
  # (standard), « demi-tige » (half_standard), « basse-tige » (bush).
  GRAFT_FORMS = %w[standard half_standard bush].freeze
  # How vigorous its rootstock is (for an apple: M27, M9, M26, MM106, MM111).
  ROOTSTOCK_VIGORS = %w[very_dwarf dwarf semi_dwarf semi_vigorous vigorous].freeze
  TRUNK_HEIGHTS = (0.2..3.0)
  ROOTSTOCK_LENGTH = 40
  GRAFT_KEYS = %w[graft_form trunk_height rootstock_vigor rootstock].freeze
  # What someone measured on the plant itself, which the 3D view and the time
  # strip draw instead of the catalogue's size: height and crown width (m),
  # trunk girth at 1.30 m (cm, a string round the trunk), and the day.
  MEASURE_RANGES = {
    "measured_height" => (0.05..80.0), "crown_width" => (0.05..60.0), "trunk_girth" => (1..2000)
  }.freeze
  MEASURE_KEYS = (MEASURE_RANGES.keys + %w[measured_on]).freeze

  # How much of `planted_on` is known: the exact day (no key), only the year
  # (the date is the 1st of January), or nothing at all, for a plant that was
  # in the ground before anyone noted it (the date is then the day it was
  # found there: planted on or before it).
  PLANTED_ON_PRECISIONS = %w[year unknown].freeze

  included do
    has_many :patch_items, -> { order(:position, :id) }, inverse_of: :map_feature, dependent: :delete_all
    has_many :plant_observations, -> { order(:observed_on, :id) }, dependent: :destroy
    has_many :plant_harvests, -> { order(:noted_on, :id) }, dependent: :destroy

    before_validation :normalize_plant_properties, if: :plant?
    validate :validate_plant, if: :plant?
    validate :validate_patch, if: :patch?
  end

  # The latest date that is « today » somewhere: the gardener's browser may
  # already be tomorrow compared with the server (UTC).
  def self.latest_today = Date.current + 1

  def plant? = kind == PLANT
  def patch? = kind == PATCH
  # Several species may grow in it: they live in `patch_items`.
  def composed? = patch? || HedgePlants::KINDS.include?(kind)

  def plant_species_id = integer_property("species_id")
  def plant_variety_id = integer_property("variety_id")

  def plant_training = properties["training"].presence

  # `strata` (its species' or palette line's) as this plant's training leaves it.
  def trained_strata(strata)
    TRAINED_STRATA.dig(plant_training, strata) || strata
  end

  # The size pruning holds a trained plant to (m), or nil when nobody set one.
  def plant_kept
    kept = properties.slice(*KEPT_KEYS).compact_blank
    return nil if kept.empty? || plant_training.nil?
    { height: kept["kept_height"]&.to_f, width: kept["kept_width"]&.to_f }
  end

  # The direction an espalier's wires run in (degrees from north), nil when nobody said.
  def espalier_bearing
    properties["espalier_bearing"] if plant_training == "espalier"
  end

  # A support plant: its sheet says so, else its species' palette role does.
  def support_plant?(palette_role = nil)
    succession = properties["succession"].presence
    succession ? succession == "support" : SUPPORT_ROLES.include?(palette_role)
  end

  # Years after planting when a support plant is removed, or nil when it stays.
  def support_until = properties["support_until"].is_a?(Integer) ? properties["support_until"] : nil

  # A grafted fruit tree: what its sheet says, or nil when it says nothing.
  def plant_graft
    graft = properties.slice(*GRAFT_KEYS).compact_blank
    return nil if graft.empty?
    { form: graft["graft_form"], trunkHeight: graft["trunk_height"]&.to_f, vigor: graft["rootstock_vigor"], rootstock: graft["rootstock"] }
  end

  # What was measured on the plant (height and crown in m, girth in cm, the
  # day), or nil when nobody measured it.
  def plant_measures
    values = MEASURE_RANGES.keys.to_h { |key| [ key, properties[key] ] }.compact
    return nil if values.empty?
    { height: values["measured_height"]&.to_f, crown: values["crown_width"]&.to_f,
      girth: values["trunk_girth"]&.to_i, on: properties["measured_on"].presence }
  end

  def planted_on
    Date.iso8601(properties["planted_on"].to_s)
  rescue Date::Error
    nil
  end

  # In the ground: a plant without a planting date is still to plant.
  def planted? = planted_on.present?

  def planted_on_precision = planted? ? properties["planted_on_precision"].presence : nil

  # The planting date when someone knows it (to the year at least), for ages
  # and growth; nil for a plant still to plant or planted at an unknown date.
  def known_planted_on = planted_on_precision == "unknown" ? nil : planted_on

  # Surface (m²) measured by PostGIS on the ellipsoid; nil for non-polygons.
  def area_m2
    return nil unless persisted?
    @area_m2 ||= measure_geometry["area"]
  end

  private
    def integer_property(key)
      value = properties[key]
      value.to_s.match?(/\A\d+\z/) ? value.to_i : nil
    end

    def normalize_plant_properties
      props = properties.dup
      %w[species_id variety_id].each do |key|
        value = props[key]
        if value.to_s.match?(/\A\d+\z/) then props[key] = value.to_i
        else props.delete(key)
        end
      end
      if props["planted_on"].present?
        props["planted_on"] = (Date.iso8601(props["planted_on"].to_s).iso8601 rescue props["planted_on"])
      else
        props.delete("planted_on")
      end
      props.delete("planted_on_precision") if props["planted_on"].blank? || props["planted_on_precision"].blank?
      # Free is the default: no key.
      props.delete("training") if props["training"].blank? || props["training"] == "free"
      # What pruning holds it to goes away with its training.
      KEPT_KEYS.each do |key|
        raw = props[key].to_s.tr(",", ".")
        if raw.blank? || props["training"].nil? then props.delete(key)
        elsif raw.match?(/\A\d+(\.\d+)?\z/) then props[key] = raw.to_f.round(2)
        end
      end
      if props["espalier_bearing"].blank? || props["training"] != "espalier" then props.delete("espalier_bearing")
      elsif props["espalier_bearing"].to_s.match?(/\A\d+(\.0+)?\z/) then props["espalier_bearing"] = props["espalier_bearing"].to_i % 180
      end
      props.delete("succession") if props["succession"].blank?
      if props["support_until"].blank?
        props.delete("support_until")
      elsif props["support_until"].to_s.match?(/\A\d+\z/)
        props["support_until"] = props["support_until"].to_i
      end
      if props["climbs_on"].blank? then props.delete("climbs_on")
      elsif props["climbs_on"].to_s.match?(/\A\d+\z/) then props["climbs_on"] = props["climbs_on"].to_i
      end
      %w[graft_form rootstock_vigor].each { |key| props.delete(key) if props[key].blank? }
      props["rootstock"] = props["rootstock"].to_s.squish
      props.delete("rootstock") if props["rootstock"].blank?
      if props["trunk_height"].blank?
        props.delete("trunk_height")
      elsif props["trunk_height"].to_s.tr(",", ".").match?(/\A\d+(\.\d+)?\z/)
        props["trunk_height"] = props["trunk_height"].to_s.tr(",", ".").to_f.round(2)
      end
      normalize_measures(props)
      self.properties = props
    end

    # Decimal commas accepted; girth in whole centimetres; the day defaults to
    # today, and goes away with the last measure.
    def normalize_measures(props)
      MEASURE_RANGES.each_key do |key|
        raw = props[key]
        if raw.blank? then props.delete(key)
        elsif raw.to_s.tr(",", ".").match?(/\A\d+(\.\d+)?\z/)
          value = raw.to_s.tr(",", ".").to_f
          props[key] = key == "trunk_girth" ? value.round : value.round(2)
        end
      end
      if MEASURE_RANGES.keys.none? { |key| props.key?(key) } then props.delete("measured_on")
      elsif props["measured_on"].blank? then props["measured_on"] = Date.current.iso8601
      else props["measured_on"] = (Date.iso8601(props["measured_on"].to_s).iso8601 rescue props["measured_on"])
      end
    end

    def validate_plant
      errors.add(:geometry, :invalid) if geometry && geometry.geometry_type != RGeo::Feature::Point
      species_id = plant_species_id
      if species_id && !PlantSpecies.exists?(species_id)
        errors.add(:properties, :invalid)
      elsif plant_variety_id && !PlantVariety.exists?(id: plant_variety_id, species_id:)
        errors.add(:properties, :invalid)
      end
      errors.add(:properties, :invalid) if plant_training && !TRAININGS.include?(plant_training)
      KEPT_KEYS.each do |key|
        next unless properties.key?(key)
        errors.add(:properties, :invalid) unless properties[key].is_a?(Numeric) && KEPT_RANGE.cover?(properties[key])
      end
      if properties.key?("espalier_bearing")
        errors.add(:properties, :invalid) unless properties["espalier_bearing"].is_a?(Integer) && ESPALIER_BEARINGS.cover?(properties["espalier_bearing"])
      end
      errors.add(:properties, :invalid) if properties["succession"] && !SUCCESSIONS.include?(properties["succession"])
      if properties.key?("support_until")
        errors.add(:properties, :invalid) unless properties["support_until"].is_a?(Integer) && SUPPORT_YEARS.cover?(properties["support_until"])
      end
      errors.add(:properties, :invalid) if properties["graft_form"] && !GRAFT_FORMS.include?(properties["graft_form"])
      errors.add(:properties, :invalid) if properties["rootstock_vigor"] && !ROOTSTOCK_VIGORS.include?(properties["rootstock_vigor"])
      errors.add(:properties, :invalid) if properties["rootstock"].to_s.length > ROOTSTOCK_LENGTH
      if properties.key?("trunk_height")
        errors.add(:properties, :invalid) unless properties["trunk_height"].is_a?(Numeric) && TRUNK_HEIGHTS.cover?(properties["trunk_height"])
      end
      MEASURE_RANGES.each do |key, range|
        next unless properties.key?(key)
        errors.add(:properties, :invalid) unless properties[key].is_a?(Numeric) && range.cover?(properties[key])
      end
      if properties["measured_on"].present?
        day = (Date.iso8601(properties["measured_on"].to_s) rescue nil)
        errors.add(:properties, :invalid) if day.nil? || day > PlantableFeature.latest_today
      end
      if properties["planted_on"].present?
        date = planted_on
        errors.add(:properties, :invalid) if date.nil? || date > PlantableFeature.latest_today
      end
      if properties.key?("planted_on_precision") && !PLANTED_ON_PRECISIONS.include?(properties["planted_on_precision"])
        errors.add(:properties, :invalid)
      end
      validate_climbs_on if properties.key?("climbs_on") && properties["climbs_on"] != properties_in_database.to_h["climbs_on"]
    end

    # What a climber climbs on: another element of the same map that can
    # carry it. Checked when it changes only: a support taken away later
    # leaves the plant editable (the sheet says the support is gone).
    def validate_climbs_on
      support = properties["climbs_on"]
      valid = support.is_a?(Integer) && support != id &&
              MapFeature.where(map_id:, id: support, kind: ClimbingSupport::KINDS).exists?
      errors.add(:properties, :invalid) unless valid
    end

    def validate_patch
      if geometry && ![ RGeo::Feature::Polygon, RGeo::Feature::MultiPolygon ].include?(geometry.geometry_type)
        errors.add(:geometry, :invalid)
      end
      exposure = properties["exposure"]
      errors.add(:properties, :invalid) if exposure.present? && !PlantVocabulary.keys(:exposures).include?(exposure)
    end
end

# A plant point's size over the years, for an AI (the MCP's get_feature):
# its adult size and years to maturity (PlantGrowth.inputs, as the 3D view
# and the editor's time strip read them), its age today, and its height and
# spread today and 1, 5, 15 and 30 years after planting (PlantGrowth::Curve,
# the browser's curve). A plant still to plant has no age: its sizes are
# counted from the day it goes into the ground.
module PlantGrowth
  class Projection
    AGES = [ 1, 5, 15, 30 ].freeze

    def initialize(feature, quantities: feature.map.planted_quantities, today: Date.current)
      @feature = feature
      @quantities = quantities
      @today = today
    end

    def as_json(*)
      return nil unless setup

      {
        strata: @strata,
        adult: { height_m: @inputs[:heightM], spread_m: @inputs[:spreadM], maturity_years: @inputs[:maturityYears] },
        indicative: @inputs[:indicative],
        crown_form: @inputs[:crownForm] || "round",
        # Measured on the plant itself: the sizes below start from it.
        measured: @measures && { height_m: @measures[:height], crown_width_m: @measures[:crown], trunk_girth_cm: @measures[:girth], on: @measures[:on] }.compact,
        training: @training,
        # The size pruning holds it to, and the direction of an espalier's wires (degrees from north).
        kept: @kept && { height_m: @kept[:height], width_m: @kept[:width] }.compact,
        espalier_bearing: @training == "espalier" ? @feature.espalier_bearing : nil,
        planted_on: @planted_on&.iso8601,
        planted_long_ago: @long_ago,
        age_years: @long_ago ? nil : age,
        support_until_years: @support_until,
        today: @long_ago ? size_at(1000) : age && size_at([ age, 0 ].max),
        by_age: AGES.to_h { |years| [ years.to_s, size_at(years) ] }
      }
    end

    # Height and spread (m) `age` years after planting, nil without a species.
    def size_at(age)
      return nil unless setup
      grown = Curve.size_at(strata: @strata, height: @inputs[:heightM], spread: @inputs[:spreadM], maturity: @inputs[:maturityYears],
                            age:, training: @training, graft: @graft, until_years: @support_until, measured: @measured, kept: @kept)
      grown && { height_m: grown[:height].round(2), spread_m: grown[:spread].round(2) }
    end

    # Years since planting today (nil for a plant still to plant or planted long ago).
    def age
      return nil unless setup && @planted_on && !@long_ago
      ((@today - @planted_on) / 365.25).round(1)
    end

    def planted_on = setup && @planted_on
    def planted_long_ago? = setup && @long_ago

    # Years after planting at which it first stands `height_m` tall (by half
    # years, up to `max_age`), nil when it never does.
    def age_reaching(height_m, max_age: 80)
      return nil unless setup
      (0..max_age * 2).map { _1 / 2.0 }.find { (size_at(_1)&.dig(:height_m) || 0) >= height_m }
    end

    # The day it is `age` years old, nil without a known planting day.
    def date_at(age)
      return nil unless age && planted_on && !planted_long_ago?
      planted_on + (age * 365.25).round
    end

    def adult_height_m = size_at(1000)&.dig(:height_m)
    private
      def setup
        return @setup if defined?(@setup)
        species = @feature.plant_species_id && PlantSpecies.find_by(id: @feature.plant_species_id)
        return @setup = false unless species

        key = [ species.id, @feature.plant_variety_id ]
        variety = key.last && PlantVariety.find_by(id: key.last)
        @strata = @quantities.strata_for(key) || species.default_strata || "shrub"
        @inputs = PlantGrowth.inputs(strata: @strata, species:, variety:)
        form = Curve.form(@strata, species.plant_type)
        @training = Curve.training(form, @feature.plant_training)
        @graft = @training == "free" ? Curve.graft(form, @feature.plant_graft) : nil
        @kept = @training == "free" ? nil : @feature.plant_kept
        @long_ago = @feature.planted_on_precision == "unknown"
        @support_until = @feature.support_plant?(@quantities.palette_role_for(key)) && !@long_ago ? @feature.support_until : nil
        @planted_on = @feature.known_planted_on
        @measures = @feature.plant_measures
        @measured = Curve.measured(@measures, planted_on: @planted_on)
        @setup = true
      end
  end
end

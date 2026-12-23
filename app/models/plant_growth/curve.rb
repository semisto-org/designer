# How big a plant is a given number of years after planting: the growth
# curve the 3D view and the editor's time strip draw in the browser
# (app/frontend/relief/growth.ts: growthShare, managedSize, sizeAt), ported
# here so the MCP can tell an AI the same sizes. Both sides are checked
# against the same cases (test/fixtures/files/growth_curve_cases.json): a
# change to one must be made to the other (then: node --experimental-strip-types
# script/growth_curve_cases.ts).
module PlantGrowth
  module Curve
    module_function

    # Size when planted (m): a bare-root whip, a one-year bush, a pot of perennial.
    PLANTING_SIZE = {
      "canopy" => [ 1.6, 0.5 ], "sub_canopy" => [ 1.3, 0.5 ], "shrub" => [ 0.5, 0.35 ], "herbaceous" => [ 0.15, 0.2 ],
      "ground_cover" => [ 0.05, 0.15 ], "vine" => [ 0.6, 0.2 ], "root" => [ 0.1, 0.15 ], "aquatic" => [ 0.2, 0.2 ]
    }.freeze

    POLLARD_HEAD = 2.0
    # The most a pollard, a coppice, a chopped-and-dropped plant or an espalier reaches between two cuts (height, spread).
    MANAGED_SIZE = { "pollard" => [ POLLARD_HEAD + 3.5, 4.0 ], "coppice" => [ 5.0, 4.0 ], "chop_and_drop" => [ 2.2, 1.8 ], "espalier" => [ 2.5, 3.0 ] }.freeze
    MANAGED_MATURITY = { "pollard" => 10, "coppice" => 10, "chop_and_drop" => 3, "espalier" => 6 }.freeze

    # How far an espalier stands out across its wires (m), and the direction they run in until someone says otherwise (degrees from north).
    ESPALIER_DEPTH = 0.5
    ESPALIER_BEARING = 90

    GRAFT_FORMS = %w[bush half_standard standard].freeze
    ROOTSTOCK_VIGORS = %w[very_dwarf dwarf semi_dwarf semi_vigorous vigorous].freeze
    GRAFT_TRUNK = { "standard" => 1.8, "half_standard" => 1.4, "bush" => 0.6 }.freeze
    FORM_VIGOR = { "standard" => "vigorous", "half_standard" => "semi_vigorous", "bush" => "semi_dwarf" }.freeze
    TRUNK_RANGE = (0.2..3.0)
    # The most a tree reaches on a weak rootstock (height, spread, years).
    VIGOR_SIZE = {
      "very_dwarf" => [ 2.0, 1.5, 4 ], "dwarf" => [ 3.0, 2.5, 5 ], "semi_dwarf" => [ 4.0, 3.5, 7 ], "semi_vigorous" => [ 5.5, 5.0, 10 ]
    }.freeze
    GRAFT_CROWN = 1.2
    GRAFTED_CROWN_AT_PLANTING = [ 0.6, 0.6 ].freeze

    # Share of the way from planting size to adult size (Chapman-Richards).
    def share(age, maturity_years)
      return 0.0 if age <= 0
      maturity = [ 1, maturity_years ].max
      [ 1.0, ((1 - Math.exp((-3.0 * age) / maturity))**1.3) / 0.93 ].min
    end

    # How the plant is drawn: a tree on its trunk, a bush, a low clump, a mat, a climber.
    def form(strata, plant_type)
      return "climber" if strata == "vine" || plant_type == "climber"
      return "tree" if strata == "canopy" || strata == "sub_canopy" || plant_type == "tree"
      return "bush" if strata == "shrub" || plant_type == "shrub" || plant_type == "small-shrub"
      return "mat" if strata == "ground_cover" || plant_type == "ground-cover"
      "clump"
    end

    def training(form, value)
      %w[tree bush].include?(form) && MANAGED_SIZE.key?(value.to_s) ? value.to_s : "free"
    end

    # A grafted tree's trunk (m) and rootstock vigour, from what its sheet says (PlantableFeature#plant_graft).
    def graft(form, data)
      return nil unless form == "tree" && data
      graft_form = GRAFT_FORMS.include?(data[:form]) ? data[:form] : nil
      given = ROOTSTOCK_VIGORS.include?(data[:vigor]) ? data[:vigor] : nil
      height = data[:trunkHeight].is_a?(Numeric) && data[:trunkHeight].finite? ? data[:trunkHeight].clamp(TRUNK_RANGE.min, TRUNK_RANGE.max) : nil
      return nil unless graft_form || given || height
      trunk = height || (graft_form ? GRAFT_TRUNK[graft_form] : { "vigorous" => GRAFT_TRUNK["standard"], "semi_vigorous" => GRAFT_TRUNK["half_standard"] }.fetch(given, GRAFT_TRUNK["bush"]))
      vigor = given || (graft_form ? FORM_VIGOR[graft_form] : trunk >= GRAFT_TRUNK["standard"] ? "vigorous" : trunk >= 1.2 ? "semi_vigorous" : "semi_dwarf")
      { trunk:, vigor: }
    end

    # The size it reaches as it is kept, and when (height, spread, years).
    # `kept`: the size pruning holds it to (PlantableFeature#plant_kept).
    def adult(height:, spread:, maturity:, training: "free", graft: nil, kept: nil)
      if (cap = MANAGED_SIZE[training])
        return [ [ height, kept&.dig(:height) || cap[0] ].min, [ spread, kept&.dig(:width) || cap[1] ].min, [ maturity, MANAGED_MATURITY[training] ].min ]
      end
      if graft
        vigor = VIGOR_SIZE[graft[:vigor]]
        return [
          [ graft[:trunk] + GRAFT_CROWN, vigor ? [ height, vigor[0] ].min : height ].max,
          vigor ? [ spread, vigor[1] ].min : spread,
          vigor ? [ maturity, vigor[2] ].min : maturity
        ]
      end
      [ height, spread, maturity ]
    end

    # Height and spread (m) `age` years after planting, or nil before it is
    # planted and once a support plant gave way (`until_years`). `measured`:
    # what someone measured on the plant ({ height:, spread:, age: }, age at
    # the measure in years, nil when its planting date is unknown).
    def size_at(strata:, height:, spread:, maturity:, age:, training: "free", graft: nil, until_years: nil, measured: nil, kept: nil)
      return nil if age.negative?
      return nil if until_years && age >= until_years
      graft = nil unless training == "free"
      start = graft ? [ graft[:trunk] + GRAFTED_CROWN_AT_PLANTING[0], GRAFTED_CROWN_AT_PLANTING[1] ] : PLANTING_SIZE.fetch(strata.to_s, PLANTING_SIZE["shrub"])
      adult_height, adult_spread, years = adult(height:, spread:, maturity:, training:, graft:, kept:)
      adult_height = [ 0.02, adult_height ].max
      adult_spread = [ 0.05, adult_spread ].max
      h0 = [ start[0], adult_height ].min
      s0 = [ start[1], adult_spread ].min
      curve = ->(a) { grown = share(a, years); [ h0 + (adult_height - h0) * grown, s0 + (adult_spread - s0) * grown ] }
      h, sp = curve.(age)
      if measured
        m_age = measured[:age]
        at_measure = curve.(m_age.nil? ? MEASURED_LONG_AGO : [ m_age, 0 ].max)
        h = from_measure(h, at_measure[0], measured[:height], age, m_age)
        sp = from_measure(sp, at_measure[1], measured[:spread], age, m_age)
        # What pruning keeps it to holds whatever was measured: the next cut brings it back.
        if kept && training != "free"
          h = [ h, kept[:height] ].compact.min
          sp = [ sp, kept[:width] ].compact.min
        end
      end
      { height: h, spread: sp }
    end

    # The age a measure is counted at when the planting date is unknown: grown.
    MEASURED_LONG_AGO = 1_000_000

    # A size from the curve, through what was measured: before the measure,
    # the curve scaled to it; after, the measure plus what the curve still
    # grows. Without a measure, the curve.
    def from_measure(value, at_measure, measure, age, measure_age)
      return value unless measure.is_a?(Numeric) && measure.positive?
      before = measure_age.nil? || age < measure_age
      return value * measure / at_measure if before && at_measure.positive?
      measure + [ 0, value - at_measure ].max
    end

    # What was measured on a plant (PlantableFeature#plant_measures) as
    # size_at reads it, or nil: the age at the measure from the planting
    # date, nil when that date is unknown (the plant was already there).
    def measured(measures, planted_on: nil)
      return nil unless measures
      height = measures[:height]
      spread = measures[:crown]
      return nil unless height || spread
      on = (Date.iso8601(measures[:on].to_s) rescue nil)
      age = planted_on && on ? [ (on - planted_on) / 365.25, 0 ].max.to_f : nil
      { height:, spread:, age: }
    end
  end
end

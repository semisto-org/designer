# How a hedge grows: a hedge, a windbreak, a hedge bank or a hedge already
# on the land is a line of shrubs or trees planted `spacing_m` apart on
# `rows` rows. It grows with the plants' curve (PlantGrowth::Curve), from a
# young whip to the height it is kept at, its band of foliage widening with
# it. Mirrors app/frontend/relief/hedges.ts (the 3D view, the time strip's
# band and shade); both sides are checked against
# test/fixtures/files/hedge_growth_cases.json.
#
#   growth = HedgeGrowth.for("hedge", { "rows" => 2 })
#   HedgeGrowth.size_at(growth, age: 5) # => { height: 2.6, width: 1.6 }
module HedgeGrowth
  KINDS = %w[hedge windbreak hedge_bank existing_hedge].freeze
  # rows, spacing (m), height kept once grown (m), years to get there, strata (the drawing library's defaults).
  DEFAULTS = {
    "hedge" => { rows: 2, spacing_m: 1.0, height_m: 3.0, maturity_years: 6, strata: "shrub" },
    "hedge_bank" => { rows: 2, spacing_m: 1.0, height_m: 3.0, maturity_years: 6, strata: "shrub" },
    "windbreak" => { rows: 3, spacing_m: 2.0, height_m: 10.0, maturity_years: 35, strata: "sub_canopy" },
    "existing_hedge" => { rows: 2, spacing_m: 1.0, height_m: 2.0, maturity_years: 6, strata: "shrub" }
  }.freeze

  module_function

  def kind?(kind) = KINDS.include?(kind.to_s)

  # { kind:, strata:, heightM:, widthM:, maturityYears:, rows:, spacingM:, rowGapM: }, or nil for
  # any other element. On a hedge bank, height_m and width_m are the bank's: its plants keep the kind's height.
  def for(kind, properties)
    kind = kind.to_s
    return nil unless kind?(kind)

    props = properties.to_h.stringify_keys
    d = DEFAULTS.fetch(kind)
    bank = kind == "hedge_bank"
    height = (!bank && positive(props["height_m"])) || d[:height_m]
    rows = (positive(props["rows"]) || d[:rows]).round.clamp(1, 6)
    spacing = positive(props["spacing_m"]) || d[:spacing_m]
    row_gap = (spacing * 0.6).clamp(0.4, 2.0).round(2)
    width = ((!bank && positive(props["width_m"])) || [ 1.5, (rows - 1) * row_gap + height * 0.4 ].max).round(2)
    { kind:, strata: d[:strata], heightM: height.to_f, widthM: width.to_f, maturityYears: d[:maturity_years],
      rows:, spacingM: spacing.to_f, rowGapM: row_gap }
  end

  # Height and width (m) `age` years after its planting (:adult once grown), or nil before it.
  def size_at(growth, age:)
    size = PlantGrowth::Curve.size_at(strata: growth[:strata], height: growth[:heightM], spread: growth[:widthM],
                                      maturity: growth[:maturityYears], age: age == :adult ? 1000.0 : age.to_f)
    size && { height: size[:height], width: size[:spread] }
  end

  # The hedge's age at `target` (a Date): a planned hedge goes into the ground
  # `planting` (today by default), one marked done on the day it was planted
  # (built_on); one already there with no date is grown (:adult).
  def age_at(feature_properties, target:, planting: Date.current)
    props = feature_properties.to_h
    return (target - planting).to_f / 365.25 if props["planned"] == true

    built = props["built_on"].is_a?(String) && (Date.iso8601(props["built_on"][0, 10]) rescue nil)
    built ? (target - built).to_f / 365.25 : :adult
  end

  # The first whole year after planting when the hedge stands at nine tenths of its height: it is « closed ».
  def closing_year(growth)
    (1..60).find { |year| (size = size_at(growth, age: year)) && size[:height] >= growth[:heightM] * 0.9 } || growth[:maturityYears]
  end

  def positive(value)
    number = Float(value, exception: false)
    number if number&.positive?
  end
end

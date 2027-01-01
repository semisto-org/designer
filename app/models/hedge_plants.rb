# The plants a hedge, a hedge bank or a windbreak needs: one every
# `spacing_m` along its line, on each of its `rows`, as its sheet says
# (« Plants à prévoir », hedge_plants in app/frontend/map/drawing/computed.ts).
# As long as a hedge does not say its species, these plants are counted apart
# from the palette: the master plan prints them next to it. Once it does
# (PatchItem), they follow one another along the line, and the palette counts
# them (PlantedQuantities).
#
#   HedgePlants.for(features)   # => { hedges: 2, plants: 441 }, without species
#   HedgePlants.in_turn(20, 3)  # => [7, 7, 6]
module HedgePlants
  KINDS = %w[hedge windbreak hedge_bank].freeze

  module_function

  # nil when none of the features is a hedge that still has to choose its species.
  def for(features)
    hedges = features.select { KINDS.include?(_1.kind) }
    said = PatchItem.where(map_feature_id: hedges.map(&:id)).distinct.pluck(:map_feature_id)
    hedges = hedges.reject { said.include?(_1.id) }
    return nil if hedges.empty?

    lengths = MapFeature.where(id: hedges.map(&:id)).pluck(:id, Arel.sql("ST_Length(geometry::geography)")).to_h
    plants = hedges.sum { |hedge| count(hedge, lengths[hedge.id].to_f) }
    { hedges: hedges.size, plants: }
  end

  def count(hedge, length_m)
    props = MapElements.defaults_for(hedge.kind).to_h.stringify_keys.merge(hedge.properties.to_h.compact)
    spacing = props["spacing_m"].to_f
    rows = props["rows"].to_i
    return 0 unless spacing.positive? && rows.positive? && length_m.positive?
    ((length_m / spacing).floor + 1) * rows
  end

  # How many plants each of its species has, the first ones one more when it does not fall right.
  def in_turn(plants, species)
    Array.new(species) { |i| [ ((plants - i) / species.to_f).ceil, 0 ].max }
  end
end

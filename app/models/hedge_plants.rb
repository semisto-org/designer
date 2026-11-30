# The plants a hedge, a hedge bank or a windbreak needs: one every
# `spacing_m` along its line, on each of its `rows`, as its sheet says
# (« Plants à prévoir », hedge_plants in app/frontend/map/drawing/computed.ts).
# A hedge has no species of its own, so these plants are counted apart from
# the palette: the master plan prints them next to it.
#
#   HedgePlants.for(features) # => { hedges: 2, plants: 441 }
module HedgePlants
  KINDS = %w[hedge windbreak hedge_bank].freeze

  module_function

  # nil when none of the features is a hedge.
  def for(features)
    hedges = features.select { KINDS.include?(_1.kind) }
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
end

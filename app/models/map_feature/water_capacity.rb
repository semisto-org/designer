# The water a pond, swale or rain garden holds when full, in m³, as the
# inspector shows it (app/frontend/map/drawing/computed.ts): a pond's bowl is
# about half its area × depth, a swale's trench half its section × length
# (a keyline dug as a swale too), a rain garden its area × depth, a
# half-moon half a disc × depth × 0.5 (a bowl), one per point or one every
# `spacing_m` along a line. A basin's steep walls hold area × depth × 0.8, a
# wetland and a dry pond are bowls like a pond, a soakaway the gaps (35 %)
# between the stones of its gravel cylinder, a tank or a pit its capacity
# (or, drawn as an outline, its area × water depth).
# nil without the sizes it needs.
module MapFeature::WaterCapacity
  WATER_CAPACITY_KINDS = %w[pond basin wetland dry_pond swale keyline rain_garden half_moon soakaway water_tank storage_pit].freeze
  TANK_KINDS = %w[water_tank storage_pit].freeze

  def water_capacity_m3
    return nil unless WATER_CAPACITY_KINDS.include?(kind)

    p = properties.to_h
    return tank_capacity_m3 if TANK_KINDS.include?(kind)

    depth = p["depth_m"].to_f
    return nil unless depth.positive?

    measures = measure_geometry
    case kind
    when "pond", "wetland", "dry_pond" then measures["area"].to_f * depth * 0.5
    when "basin" then measures["area"].to_f * depth * 0.8
    when "soakaway"
      diameter = p["diameter_m"].to_f
      diameter.positive? ? Math::PI * (diameter / 2)**2 * depth * 0.35 : nil
    when "swale", "keyline"
      return nil if kind == "keyline" && p["use"].present? && p["use"] != "swale"

      p["width_m"].to_f.positive? ? measures["length"].to_f * p["width_m"].to_f * depth * 0.5 : nil
    when "rain_garden" then measures["area"].to_f * depth
    when "half_moon"
      diameter = p["diameter_m"].to_f
      count = half_moon_count
      diameter.positive? && count ? count * Math::PI * (diameter / 2)**2 / 2 * depth * 0.5 : nil
    end
  end

  # A tank or a pit: an outline (a masonry cistern under a kiosk) holds its
  # area × water depth, straight walls; a point its capacity_l.
  def tank_capacity_m3
    p = properties.to_h
    depth = p["depth_m"].to_f
    if %w[Polygon MultiPolygon].include?(geometry&.geometry_type&.type_name) && depth.positive?
      return measure_geometry["area"].to_f * depth
    end
    p["capacity_l"].is_a?(Numeric) && p["capacity_l"].positive? ? p["capacity_l"] / 1000.0 : nil
  end

  # One half-moon for a point; along a line, one every `spacing_m`.
  def half_moon_count
    return 1 if geometry.respond_to?(:x)

    spacing = properties.to_h["spacing_m"].to_f
    spacing.positive? ? (measure_geometry["length"].to_f / spacing).floor + 1 : nil
  end
end

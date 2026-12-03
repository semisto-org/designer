# What a roof can give in a year and how to equip it: the rain it collects
# (area × runoff share × annual rainfall), the tank that suits it, the
# downspouts it needs and their diameter, and whether the tanks it already
# feeds are too small, right, or too big to ever fill.
#
#   WaterLinks::RoofSizing.new(map).for(roof)
#   # => { areaM2: 200.0, runoffPct: 90, annualRainfallMm: 820.0, rainfallDefault: false,
#   #      annualLiters: 147600, tankLowL: 8900, tankHighL: 36900, tankL: 10000, verdict: "ok",
#   #      tanks: [{ id: 7, label: "Cuve", liters: 10000 }],
#   #      downspouts: [{ id: 3, areaM2: 100.0, diameterMm: 120, currentMm: 80 }], advisedDownspouts: 2 }
#
# The rules are orders of magnitude, written down in app/design_guides/water.md:
# - tank: from about 6 % of the year's yield (DIN 1989-1, a house's toilets
#   and washing machine, three weeks of reserve) to a quarter of it (three
#   months of rain, enough to water a garden through a dry summer);
# - downspout: 1 cm² of section per m² of roof it drains, rounded up to a
#   standard size (60, 80, 100, 120, 150 mm); one 100 mm downspout drains
#   about 78 m².
# Without a rainfall known for the place, 800 mm a year (`rainfallDefault`).
module WaterLinks
  class RoofSizing
    DEFAULT_RAINFALL_MM = 800.0
    LOW_SHARE = 0.06
    HIGH_SHARE = 0.25
    DIAMETERS_MM = [ 60, 80, 100, 120, 150 ].freeze
    AREA_PER_100_MM = 78.0
    TANK_KINDS = MapFeature::WaterCapacity::TANK_KINDS

    def self.roof?(feature)
      Collection::ROOF_KINDS.include?(feature.kind) && %w[Polygon MultiPolygon].include?(feature.geometry&.geometry_type&.type_name)
    end

    # The smallest standard diameter (mm) whose section (cm²) covers the area (m²).
    def self.diameter_mm(area_m2)
      needed_cm = 2 * Math.sqrt(area_m2.to_f / Math::PI)
      DIAMETERS_MM.find { _1 / 10.0 >= needed_cm } || DIAMETERS_MM.last
    end

    def initialize(map, collection: Collection.new(map))
      @map = map
      @collection = collection
    end

    def for(roof)
      return nil unless self.class.roof?(roof)

      area = roof.measure_geometry["area"].to_f
      share = Collection.runoff_pct(roof.kind, roof.properties)
      rainfall = @map.effective_water_settings["annual_rainfall_mm"]&.to_f
      default = rainfall.nil? || !rainfall.positive?
      rainfall = DEFAULT_RAINFALL_MM if default
      annual = (area * share / 100.0 * rainfall).round
      spouts = @collection.collectors.values.select { _1[:roofId] == roof.id }
      own = @map.features.where(id: spouts.map { _1[:id] }).to_h { [ _1.id, _1.properties.to_h["diameter_mm"] ] }
      tanks = fed_tanks([ roof.id, *spouts.map { _1[:id] } ])
      tank_l = tanks.sum { _1[:liters] }
      low = round_hundred(annual * LOW_SHARE)
      high = round_hundred(annual * HIGH_SHARE)
      {
        areaM2: area.round(1), runoffPct: share, annualRainfallMm: rainfall, rainfallDefault: default,
        annualLiters: annual, tankLowL: low, tankHighL: high,
        tankL: tanks.any? ? tank_l : nil, verdict: verdict(tanks, tank_l, low, annual), tanks:,
        downspouts: spouts.map { |s| { id: s[:id], areaM2: s[:areaM2], diameterMm: self.class.diameter_mm(s[:areaM2]), currentMm: own[s[:id]] } },
        advisedDownspouts: [ (area / AREA_PER_100_MM).ceil, 1 ].max
      }
    end

    # Every roof of the map, for the MCP.
    def all
      roofs = @map.features.active.where(kind: Collection::ROOF_KINDS)
        .where("ST_GeometryType(geometry) IN ('ST_Polygon', 'ST_MultiPolygon')").order(:id)
      roofs.filter_map { |roof| self.for(roof)&.merge(id: roof.id, kind: roof.kind, label: label(roof), layer: roof.layer) }
    end

    private
      def verdict(tanks, liters, low, annual)
        return "none" if tanks.empty?
        return "under" if liters < low
        return "over" if liters > annual

        "ok"
      end

      def fed_tanks(source_ids)
        links = @map.features.active.where(kind: MapElements.link_kinds).select { source_ids.include?(_1.water_link_from_id) }
        ids = links.map(&:water_link_to_id).compact.uniq
        @map.features.active.where(id: ids, kind: TANK_KINDS).order(:id).map do |tank|
          { id: tank.id, kind: tank.kind, label: label(tank), liters: (tank.tank_capacity_m3.to_f * 1000).round }
        end
      end

      def label(feature) = feature.name.presence || MapElements.label(feature.kind)

      def round_hundred(liters) = ((liters / 100.0).round * 100).to_i
  end
end

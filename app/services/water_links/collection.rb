# What the surfaces of a map collect when it rains, as the 3D rain and the
# inspector count it (app/frontend/map/water/collection.ts): a roof, a
# terrace, a yard, a path or a drawn zone linked to a tank, a pond or a swale
# sends it the share of its rain that runs off (config/water_runoff.json, or
# `runoff_pct` on the element). A roof with downspouts gives each of them the
# part of the roof nearest to it (a Voronoi split of the roof), and sends its
# rain through them only.
#
#   WaterLinks::Collection.new(map).for(feature)
#   # => { areaM2: 48.2, runoffPct: 90, litersPer10Mm: 434, roofId: 12 }   a downspout
#   # => { fedAreaM2: 96.4, litersPer10Mm: 868 }                           a tank
module WaterLinks
  class Collection
    TABLE = JSON.parse(Rails.root.join("config/water_runoff.json").read).freeze
    ROOF_KINDS = TABLE.fetch("roof_kinds").freeze
    SNAP_M = 2.0
    NOT_COLLECTING_LAYERS = %w[water networks plants].freeze

    def self.runoff_pct(kind, properties)
      own = properties.to_h["runoff_pct"]
      return own.to_f.clamp(0, 100) if own.is_a?(Numeric)

      if ROOF_KINDS.include?(kind)
        TABLE["roof"].fetch(properties.to_h["roof"].to_s, TABLE["roof"]["default"])
      else
        TABLE["surface"].fetch(properties.to_h["surface"].to_s, TABLE["default"])
      end
    end

    def initialize(map)
      @map = map
    end

    # The collection of a downspout or a surface that sends its rain, or
    # what reaches a tank, a pit, a pond… from them; nil for anything else.
    def for(feature)
      own = collectors[feature.id]
      return own.merge(litersPer10Mm: liters(own)) if own

      fed = collectors.values.select { |c| outgoing_to(c[:id]).include?(feature.id) }
      return nil if fed.empty?

      { fedAreaM2: fed.sum { _1[:areaM2] }.round(1), litersPer10Mm: fed.sum { liters(_1) } }
    end

    # id → { id:, kind:, areaM2:, runoffPct:, roofId: }
    def collectors
      @collectors ||= begin
        out = {}
        zones.each { |id, zone| out[id] = zone }
        drained = zones.values.map { _1[:roofId] }.to_set
        links.each do |link|
          from = link.water_link_from_id
          next if from.nil? || out.key?(from) || drained.include?(from)
          source = features_by_id[from]
          next if source.nil? || source.kind == "downspout" || NOT_COLLECTING_LAYERS.include?(source.layer)
          area = collecting_area(source)
          next unless area&.positive?
          out[from] = { id: from, kind: source.kind, areaM2: area.round(1), runoffPct: self.class.runoff_pct(source.kind, source.properties) }
        end
        out
      end
    end

    private
      def liters(collector) = (collector[:areaM2] * collector[:runoffPct] / 100.0 * 10).round

      def outgoing_to(id) = links.select { _1.water_link_from_id == id }.map(&:water_link_to_id)

      def active = @map.features.where(status: "active")

      def links = @links ||= active.where(kind: MapElements.link_kinds).to_a

      def features_by_id = @features_by_id ||= active.where(id: links.map(&:water_link_from_id).compact).index_by(&:id)

      def collecting_area(feature)
        case feature.geometry&.geometry_type&.type_name
        when "Polygon", "MultiPolygon" then feature.measure_geometry["area"].to_f
        when "LineString"
          width = feature.properties.to_h["width_m"]
          MapElements.collecting_line_kinds.include?(feature.kind) && width.is_a?(Numeric) ? feature.measure_geometry["length"].to_f * width : nil
        end
      end

      # Downspout id → its part of the roof it stands on.
      def zones
        @zones ||= begin
          downspouts = active.where(kind: "downspout").where("ST_GeometryType(geometry) = 'ST_Point'").to_a
          next_zones = {}
          by_roof = downspouts.group_by { roof_of(_1) }
          by_roof.each do |roof, list|
            next unless roof
            share = self.class.runoff_pct(roof.kind, roof.properties)
            areas_for(roof, list).each do |id, area|
              next_zones[id] = { id:, kind: "downspout", areaM2: area.round(1), runoffPct: share, roofId: roof.id }
            end
          end
          next_zones
        end
      end

      def roof_of(downspout)
        active.where(kind: ROOF_KINDS).where("ST_GeometryType(geometry) = 'ST_Polygon'")
          .where("ST_DWithin(geometry::geography, (SELECT geometry FROM map_features WHERE id = ?)::geography, ?)", downspout.id, SNAP_M)
          .order(Arel.sql(MapFeature.sanitize_sql_array([ "ST_Distance(geometry::geography, (SELECT geometry FROM map_features WHERE id = ?)::geography)", downspout.id ])))
          .first
      end

      # Each downspout's area (m²): the roof split by a Voronoi diagram of its downspouts.
      def areas_for(roof, downspouts)
        return { downspouts.first.id => roof.measure_geometry["area"].to_f } if downspouts.one?

        sql = MapFeature.sanitize_sql_array([ <<~SQL, roof.id, downspouts.map(&:id) ])
          WITH roof AS (SELECT geometry FROM map_features WHERE id = ?),
               spouts AS (SELECT id, geometry FROM map_features WHERE id IN (?)),
               cells AS (
                 SELECT (ST_Dump(ST_VoronoiPolygons(ST_Collect(spouts.geometry), 0.0, ST_Expand(roof.geometry, 0.01)))).geom AS cell
                 FROM spouts, roof GROUP BY roof.geometry
               )
          SELECT spouts.id, ST_Area(ST_Intersection(cells.cell, roof.geometry)::geography)
          FROM cells JOIN spouts ON ST_Intersects(cells.cell, spouts.geometry), roof
        SQL
        MapFeature.connection.select_rows(sql).to_h { |id, area| [ id.to_i, area.to_f ] }
      end
  end
end

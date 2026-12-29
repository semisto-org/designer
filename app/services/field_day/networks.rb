module FieldDay
  # The pipes and cables the map knows that cross a work, or run within two
  # metres of it: where one drives stakes and digs, a matter of safety.
  #
  # Two readings, never mixed. `known?` says that there is one, and nothing
  # more: it goes on the paper, in the tasks, to a viewer and to a team's AI
  # colleague. `as_json` names each and says between which stakes: for the
  # screen of someone who may see the networks (Networks.shown_to?).
  class Networks
    NEAR_M = 2
    MOST = 12
    # Where the two meet, else the place of the work the network comes nearest to.
    NEAR_SQL = <<~SQL.squish.freeze
      WITH dug AS (SELECT ST_GeomFromText(:work, 4326) AS work, ST_GeomFromText(:line, 4326) AS line)
      SELECT near.id, ST_Distance(near.geometry::geography, dug.work::geography),
        ST_AsGeoJSON(ST_Intersection(near.geometry, dug.line), 9), ST_AsGeoJSON(ST_ClosestPoint(dug.line, near.geometry), 9)
      FROM map_features near CROSS JOIN dug
      WHERE near.id IN (:ids) AND ST_DWithin(near.geometry::geography, dug.work::geography, :near)
      ORDER BY near.id LIMIT :most
    SQL

    # Owner and editors: a viewer's page never tells a kind or a place.
    def self.shown_to?(role) = %w[owner editor].include?(role.to_s)

    def initialize(staking)
      @staking = staking
    end

    def known? = found.any?

    # [{ kind:, label:, overhead:, crosses:, spots: [[4, 5]], metres: }]: a spot
    # is the two stakes it lies between, or the one it is nearest to.
    def as_json(*)
      @as_json ||= found.map do |feature, metres, crossed|
        overhead = feature.kind.end_with?("_line") && feature.properties["buried"] == false
        { kind: feature.kind, label: MapFeature.labels_for([ feature ])[feature.id], overhead: (true if overhead), crosses: (true if metres.zero?),
          spots: crossed.map { spot(_1) }.uniq.first(4), metres: (metres.round(1) if metres.positive?) }.compact
      end
    end

    private
      attr_reader :staking

      def points? = staking.shape == "points"

      # [[feature, metres from the work, positions on the work it crosses or comes nearest to]]
      def found
        @found ||= begin
          ids = staking.map.features.active.on_the_ground.where(layer: "networks").ids
          rows = ids.empty? ? [] : MapFeature.connection.select_rows(MapFeature.sanitize_sql([ NEAR_SQL, { ids:, work:, line:, near: NEAR_M, most: MOST } ]))
          features = staking.map.features.where(id: rows.map(&:first)).index_by(&:id)
          rows.map { |id, metres, *spots| [ features[id], metres.to_f, positions(spots) ] }
        end
      end

      def positions(spots)
        spots.map { |geojson| geojson ? flat(JSON.parse(geojson)) : [] }.find(&:any?).to_a.map { |lng, lat| [ lng, lat ] }
      end

      # Where a network runs along the work, its two ends say it.
      def flat(geometry)
        case geometry["type"]
        when "Point" then [ geometry["coordinates"].presence ].compact # an empty one has no coordinates
        when "MultiPoint" then geometry["coordinates"]
        when "LineString" then geometry["coordinates"].values_at(0, -1).compact
        when "MultiLineString" then geometry["coordinates"].flat_map { _1.values_at(0, -1) }
        when "GeometryCollection" then geometry["geometries"].flat_map { flat(_1) }
        else []
        end
      end

      # The numbers of the stakes it lies between, on the whole line.
      def spot(position)
        stakes = staking.whole
        return [ stakes.each_index.min_by { Geodesy.distance(stakes[_1].position, position) } + 1 ] if points?

        along = outline.foot(position).last
        i = stakes.each_index.reverse_each.find { stakes[_1].along <= along + 0.05 } unless turned?
        i ||= stakes.each_index.min_by { |k| (along - stakes[k].along) % outline.length }
        return [ i + 1 ] if (along - stakes[i].along).abs < 0.3 || (!outline.closed && i == stakes.size - 1)
        [ i + 1, (i + 1) % stakes.size + 1 ]
      end

      # Round a pond, stake 1 is not where its outline begins.
      def turned? = outline.closed

      def outline = @outline ||= Outline.of(staking.feature)

      # What one digs (WKT): the ground a pond or a shelter covers, or the line.
      def work
        return "MULTIPOINT(#{text(staking.whole.map(&:position))})" if points?
        outline.closed ? "POLYGON((#{text(outline.path)}))" : line
      end

      # Its line or rim, as the map draws it (rounded bends included).
      def line = points? ? work : "LINESTRING(#{text(outline.path)})"

      def text(positions) = positions.map { |lng, lat| "#{Float(lng)} #{Float(lat)}" }.join(", ")
  end
end

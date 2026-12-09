module Networks
  # An overhead power line and the trees that will reach it (C18, Eric,
  # December 2026, Barsy: « la ligne est à 10 m, réserve de 3 ou 6 m de
  # chaque côté »). For each electric line drawn as not buried, with its
  # height: the strip kept clear on each side (`clearance_m`, 3 m by
  # default), and every tree of the design or already there whose trunk
  # stands in it and whose height will reach the line's, with the year it
  # does (PlantGrowth::Projection, the 3D view's curve). Networks are
  # sensitive: callers show this only where networks are shown.
  class PowerCorridor
    DEFAULT_CLEARANCE_M = 3.0
    MAX_AGE = 80

    Tree = Data.define(:feature_id, :label, :existing, :height_now_m, :adult_height_m, :reaches_on, :reaches_at_age, :distance_m) do
      def as_json(*)
        { featureId: feature_id, label:, existing:, heightNowM: height_now_m, adultHeightM: adult_height_m,
          reachesOn: reaches_on&.iso8601, reachesAtAge: reaches_at_age, distanceM: distance_m }.compact
      end
    end

    Line = Data.define(:feature_id, :label, :height_m, :clearance_m, :trees) do
      def as_json(*)
        { featureId: feature_id, label:, heightM: height_m, clearanceM: clearance_m, trees: trees.map(&:as_json) }
      end
    end

    def self.overhead?(feature)
      feature.kind == "electric_line" && feature.properties["buried"] == false && feature.properties["height_m"].to_f.positive?
    end

    def initialize(map, today: Date.current)
      @map = map
      @today = today
    end

    def lines
      @lines ||= overhead_lines.map { line_for(_1) }
    end

    # Trees in a corridor, by feature id: the inspector's alert on a tree.
    def tree_alerts
      lines.flat_map { |line| line.trees.map { [ _1.feature_id, { line: line.label, lineHeightM: line.height_m, **_1.as_json } ] } }.to_h
    end

    def as_json(*) = lines.map(&:as_json)

    private
      def overhead_lines
        @map.features.active.in_design.where(layer: "networks", kind: "electric_line").select { self.class.overhead?(_1) }
      end

      def clearance(line)
        value = line.properties["clearance_m"]
        value.present? ? value.to_f : DEFAULT_CLEARANCE_M
      end

      def line_for(line)
        height = line.properties["height_m"].to_f
        width = clearance(line)
        near = near_trees(line, width)
        labels = MapFeature.labels_for(near.map(&:first))
        quantities = @map.planted_quantities
        trees = near.filter_map { |feature, distance| tree(feature, distance, height, labels[feature.id], quantities) }
        Line.new(feature_id: line.id, label: line.name.presence || I18n.t("editor.kinds.electric_line", default: "electric_line"),
                 height_m: height, clearance_m: width, trees: trees.sort_by { [ _1.reaches_on || Date.new(9999), _1.label.to_s ] })
      end

      # Trunks within the strip, with their distance to the line (m).
      def near_trees(line, width)
        scope = @map.features.active.in_design.of_the_project
                    .where("(layer = 'plants' AND kind = 'plant') OR (layer = 'existing' AND kind = 'existing_tree')")
                    .where("ST_DWithin(map_features.geometry::geography, (SELECT geometry FROM map_features l WHERE l.id = ?)::geography, ?)", line.id, width)
        distances = scope.pluck(:id, Arel.sql(MapFeature.sanitize_sql_array([ "ST_Distance(map_features.geometry::geography, (SELECT geometry FROM map_features l WHERE l.id = ?)::geography)", line.id ]))).to_h
        scope.to_a.map { [ _1, distances[_1.id].to_f.round(1) ] }
      end

      def tree(feature, distance, line_height, label, quantities)
        if feature.kind == "existing_tree"
          height = feature.properties["height_m"].to_f
          return nil unless height.positive? && height >= line_height
          return Tree.new(feature_id: feature.id, label:, existing: true, height_now_m: height, adult_height_m: nil,
                          reaches_on: nil, reaches_at_age: nil, distance_m: distance)
        end

        projection = PlantGrowth::Projection.new(feature, quantities:, today: @today)
        adult = projection.adult_height_m
        return nil unless adult && adult >= line_height
        age = projection.age_reaching(line_height, max_age: MAX_AGE)
        now = projection.age && projection.size_at([ projection.age, 0 ].max)
        Tree.new(feature_id: feature.id, label:, existing: false, height_now_m: now&.dig(:height_m), adult_height_m: adult,
                 reaches_on: projection.date_at(age), reaches_at_age: age, distance_m: distance)
      end
  end
end

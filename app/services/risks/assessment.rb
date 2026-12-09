module Risks
  # « Risques extrêmes » (R05, with C18 and C19 of Eric's day, December
  # 2026): what fire, frost, wind, heavy rain, an overhead line or a falling
  # tree could do to this place, each with where it is, why Terranova says
  # so and what to do about it. Read from what is drawn on the map (zones
  # marked at fire risk, sectors, ponds and their spillway, buildings, trees
  # and their growth) and, when the map's plan has the analyses, from the
  # climate of the place. Nothing here is a model of the hazard itself: it
  # points at the places to go and look at.
  #
  #   Risks::Assessment.new(map, include_networks: true).items
  #   # => [Item(key: "tree_fall:12", kind: "tree_fall", severity: "high", feature_ids: [12, 40], point: [4.9, 50.3],
  #   #          title: "…", why: "…", todo: "…"), …]
  #
  # `key` is stable from one reading to the next (Risks::Watch tells the
  # map's designer about new keys). Networks are sensitive: power lines are
  # read only with `include_networks`.
  class Assessment
    KINDS = %w[fire frost wind rain power_line tree_fall chill].freeze
    SEVERITIES = %w[high watch].freeze
    BUILDING_KINDS = %w[building greenhouse shelter shed fruit_store poultry_house].freeze
    POND_KINDS = Relief::OverflowPoint::KINDS
    FIRE_BUFFER_M = 20.0
    # Trees farther than this from a building cannot fall on it.
    FALL_SEARCH_M = 45.0
    # A plant under this adult height is not counted as a falling tree.
    FALL_MIN_HEIGHT_M = 4.0
    TREE_STRATA = %w[canopy sub_canopy].freeze
    NAMES_SHOWN = 4

    Item = Data.define(:key, :kind, :severity, :feature_ids, :point, :title, :why, :todo) do
      def as_json(*)
        { key:, kind:, severity:, featureIds: feature_ids, point:, title:, why:, todo: }
      end
    end

    # `climate`: the forecast provider for the frost check (:auto, or false
    # to skip it); `observed`: the observed climate's indicators (wind,
    # winter cold), read from the map's cell when nil.
    def initialize(map, include_networks: false, today: Date.current, climate: :auto, observed: nil)
      @map = map
      @include_networks = include_networks
      @today = today
      @climate = climate
      @observed = observed
    end

    def items
      @items ||= [ *fire, *frost, *wind, *rain, *power_lines, *tree_falls, *chill ]
                 .sort_by { [ SEVERITIES.index(_1.severity), KINDS.index(_1.kind), _1.key ] }
    end

    def keys = items.map(&:key)

    def as_json(*)
      { items: items.map(&:as_json), counts: KINDS.index_with { |kind| items.count { _1.kind == kind } }.select { _2.positive? } }
    end

    private
      def features = @map.features.active.in_design

      def t(key, **) = I18n.t("risks.#{key}", **)

      # 2,5 or 8: one decimal at most, with the comma French and Dutch write.
      def num(value) = ActiveSupport::NumberHelper.number_to_rounded(value, precision: 1, separator: ",", strip_insignificant_zeros: true)

      def label(feature) = (@labels ||= {})[feature.id] ||= MapFeature.labels_for([ feature ])[feature.id]

      def names(list) = list.first(NAMES_SHOWN).map { label(_1) }.join(", ") + (list.size > NAMES_SHOWN ? " …" : "")

      # A point on or in each feature, [lng, lat].
      def point_of(feature)
        @points ||= {}
        @points[feature.id] ||= begin
          json = MapFeature.where(id: feature.id).pick(Arel.sql("ST_AsGeoJSON(ST_PointOnSurface(geometry))"))
          json && JSON.parse(json)["coordinates"].map { _1.round(7) }
        end
      end

      def middle(list)
        points = list.filter_map { point_of(_1) }
        return nil if points.empty?
        [ (points.sum(&:first) / points.size).round(7), (points.sum(&:last) / points.size).round(7) ]
      end

      def item(key, kind, severity, feature_ids, point, title, why, todo)
        Item.new(key:, kind:, severity:, feature_ids: feature_ids.uniq, point:, title:, why:, todo:)
      end

      # Pairs [feature, distance m] of `scope` within `metres` of `feature`.
      def within(scope, feature, metres)
        distance = MapFeature.sanitize_sql_array([ "ST_Distance(map_features.geometry::geography, (SELECT geometry FROM map_features f WHERE f.id = ?)::geography)", feature.id ])
        near = scope.where("ST_DWithin(map_features.geometry::geography, (SELECT geometry FROM map_features f WHERE f.id = ?)::geography, ?)", feature.id, metres)
        distances = near.pluck(:id, Arel.sql(distance)).to_h
        near.to_a.map { [ _1, distances[_1.id].to_f.round(1) ] }
      end

      def buildings = features.where(kind: BUILDING_KINDS).where("ST_GeometryType(geometry) = 'ST_Polygon'")

      def sectors(type) = features.where(kind: "sector").select { _1.properties.to_h["sector_type"] == type }

      # --- Fire: zones that burn easily, and the fire sectors ---------------

      def fire
        zones = features.where(kind: "land_cover").select { _1.properties.to_h["fire_risk"] == true }
        from_zones = zones.map do |zone|
          buffer = Float(zone.properties["fire_buffer_m"], exception: false)
          buffer = FIRE_BUFFER_M unless buffer&.positive?
          near = within(buildings.where.not(id: zone.id), zone, buffer).map(&:first)
          why = near.any? ? t("fire.zone.why_buildings", buffer: buffer.round, names: names(near)) : t("fire.zone.why", buffer: buffer.round)
          item("fire:#{zone.id}", "fire", near.any? ? "high" : "watch", [ zone.id, *near.map(&:id) ], point_of(zone),
               t("fire.zone.title", name: label(zone)), why, t("fire.zone.todo", buffer: buffer.round))
        end
        from_sectors = sectors("fire").map do |sector|
          item("fire:sector:#{sector.id}", "fire", "watch", [ sector.id ], point_of(sector),
               t("fire.sector.title", name: sector.name.presence || t("fire.sector.unnamed")), t("fire.sector.why"), t("fire.sector.todo"))
        end
        from_zones + from_sectors
      end

      # --- Frost: frost pockets, and plants the place's cold can kill -----

      def frost
        pockets = sectors("frost").map do |sector|
          item("frost:sector:#{sector.id}", "frost", "watch", [ sector.id ], point_of(sector),
               t("frost.sector.title", name: sector.name.presence || t("frost.sector.unnamed")), t("frost.sector.why"), t("frost.sector.todo"))
        end
        [ *pockets, *cold_plants ]
      end

      # Plants whose cold limit the place's coldest nights already reach
      # (Climate::PlantCheck, the « Climat » panel's check): a paid analysis.
      def cold_plants
        return [] unless climate_entitled?
        normals = current_normals or return []
        at_risk = MapPlantInventory.new(@map).lines.select do |line|
          line.species && Climate::PlantCheck.new(Climate::PlantTraits.from(line.species), potted: potted_species_ids.include?(line.species_id)).today(normals)[:status] == "at_risk"
        end
        return [] if at_risk.empty?
        plants = features.where(layer: "plants").to_a.select { at_risk.map(&:species_id).include?(_1.plant_species_id) }
        return [] if plants.empty?
        [ item("frost:plants", "frost", "high", plants.map(&:id), middle(plants), t("frost.plants.title", count: plants.size),
               t("frost.plants.why", names: at_risk.first(NAMES_SHOWN).map(&:display_name).join(", "), min: normals[:extreme_min_c]&.round),
               t("frost.plants.todo")) ]
      end

      def climate_entitled? = @climate != false && Entitlements.for_map(@map).analyses?

      def current_normals
        result = (@climate == :auto ? Providers::Climate.for(@map.region) : @climate).current_normals(Providers::Climate::Point.from(@map.center))
        result.available? ? result.data[:normals] : nil
      rescue StandardError => error
        Rails.logger.info("[risks] climate unavailable: #{error.message}")
        nil
      end

      def potted_species_ids = @potted ||= Climate::PottedPlants.new(@map).only_potted_species_ids

      # --- Wind: trees no hedge shelters yet ------------------------------

      def wind
        shelter = Wind::Shelter.new(@map, climate: @observed)
        return [] if shelter.winds.empty?
        trees = shelter.trees(limit: 400)[:trees]
        %w[cold_wind wind].filter_map do |type|
          exposed = trees.select { |tree| tree[:exposed].any? { _1[:type] == type && _1[:sheltered_from].nil? } }
          next if exposed.empty?
          list = features.where(id: exposed.map { _1[:id] }).to_a
          item("wind:#{type}", "wind", "watch", list.map(&:id), middle(list), t("wind.#{type}.title", count: list.size),
               t("wind.#{type}.why", names: names(list)), t("wind.todo"))
        end
      end

      # --- Heavy rain: ponds with no spillway, flood sectors --------------

      def rain
        ponds = features.where(kind: POND_KINDS).where("ST_GeometryType(geometry) = 'ST_Polygon'").to_a
        outlets = features.where(kind: %w[spillway overflow_pipe])
        without = ponds.reject { |pond| within(outlets, pond, Relief::OverflowPoint::SNAP_M).any? }
        from_ponds = without.map do |pond|
          item("rain:#{pond.id}", "rain", "watch", [ pond.id ], point_of(pond), t("rain.pond.title", name: label(pond)), t("rain.pond.why"), t("rain.pond.todo"))
        end
        from_sectors = sectors("flood").map do |sector|
          item("rain:sector:#{sector.id}", "rain", "watch", [ sector.id ], point_of(sector),
               t("rain.sector.title", name: sector.name.presence || t("rain.sector.unnamed")), t("rain.sector.why"), t("rain.sector.todo"))
        end
        from_ponds + from_sectors
      end

      # --- Overhead power lines (C18) ------------------------------------

      def power_lines
        return [] unless @include_networks
        Networks::PowerCorridor.new(@map, today: @today).lines.flat_map do |line|
          line.trees.map do |tree|
            reached = tree.existing || (tree.reaches_on && tree.reaches_on <= @today)
            line_m, distance = num(line.height_m), num(tree.distance_m)
            why = if tree.existing then t("power_line.why_existing", height: num(tree.height_now_m), line: line_m, distance:)
            elsif tree.reaches_on then t("power_line.why_year", year: tree.reaches_on.year, adult: num(tree.adult_height_m), line: line_m, distance:)
            else t("power_line.why", adult: num(tree.adult_height_m), line: line_m, distance:)
            end
            item("power_line:#{tree.feature_id}", "power_line", reached ? "high" : "watch", [ tree.feature_id, line.feature_id ],
                 point_of(MapFeature.new(id: tree.feature_id)), t("power_line.title", name: tree.label, line: line.label), why, t("power_line.todo"))
          end
        end
      end

      # --- Trees that could fall on a building (C19) ---------------------

      def tree_falls
        quantities = @map.planted_quantities
        buildings.to_a.filter_map do |building|
          candidates = features.where("(layer = 'plants' AND kind = 'plant') OR (layer = 'existing' AND kind = 'existing_tree')")
          # A trunk inside the walls is a drawing slip (or a courtyard), not a tree that falls on them.
          falls = within(candidates, building, FALL_SEARCH_M).filter_map { |tree, distance| fall(tree, distance, quantities) if distance.positive? }
          next if falls.empty?
          trees = falls.map(&:first)
          severity = falls.any? { _1[4] } ? "high" : "watch"
          details = falls.first(NAMES_SHOWN).map do |tree, on, height, distance, _reached|
            on ? t("tree_fall.detail_year", name: label(tree), height: num(height), distance: num(distance), year: on.year) : t("tree_fall.detail", name: label(tree), height: num(height), distance: num(distance))
          end
          item("tree_fall:#{building.id}", "tree_fall", severity, [ building.id, *trees.map(&:id) ], point_of(building),
               t("tree_fall.title", count: trees.size, name: label(building)), details.join(" · "), t("tree_fall.todo"))
        end
      end

      # [tree, the day its height reaches the distance (nil: already or
      # unknown), its height, the distance, whether it already reaches] or nil.
      def fall(tree, distance, quantities)
        if tree.kind == "existing_tree"
          height = Float(tree.properties["height_m"], exception: false)
          return height && height > distance ? [ tree, nil, height, distance, true ] : nil
        end
        projection = PlantGrowth::Projection.new(tree, quantities:, today: @today)
        adult = projection.adult_height_m
        return nil unless adult && adult >= FALL_MIN_HEIGHT_M && adult > distance
        strata = tree.properties.to_h["strata"].presence || quantities.strata_for([ tree.plant_species_id, tree.plant_variety_id ])
        return nil if strata && !TREE_STRATA.include?(strata)
        on = projection.date_at(projection.age_reaching(distance))
        reached = projection.planted_long_ago? || (on.present? && on <= @today)
        [ tree, (on unless reached), adult, distance, reached ]
      end

      # --- Winters too mild for a species' chill requirement (K02) -------

      def chill = Climate::ChillRisk.new(@map, climate: @observed).items.map { item(*_1) }
  end
end

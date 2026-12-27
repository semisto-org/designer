module Mcp
  module Tools
    class GetFeature < Base
      arguments(
        properties: {
          map_id: { type: "integer", minimum: 1, description: :map_id },
          feature_id: { type: "integer", minimum: 1, description: :feature_id }
        },
        required: %w[map_id feature_id]
      )
      hints

      def perform(map_id:, feature_id:)
        map = find_map!(map_id)
        feature = map.features.where.not(status: "rejected").find_by(id: feature_id)
        feature = nil if feature&.layer == "networks" && !sees_networks?
        raise ToolError, t("errors.feature_not_found", id: feature_id) unless feature
        measures = feature.measure_geometry.transform_keys { |k| "#{k}_m#{k == 'area' ? '2' : ''}" }
        feature_json(feature, zone: PermacultureZones::Lookup.new(map).for_feature(feature)).merge(
          measures: measures.reject { |_, v| v.zero? },
          created_at: feature.created_at.iso8601,
          **plant_journal(feature),
          **plant_growth(feature),
          **plant_place(map, feature),
          **height_from_above(map, feature),
          **water_links(map, feature),
          **overflow(map, feature),
          **element_guide(feature),
          **rain_check(feature)
        )
      end

      private
        JOURNAL_ENTRIES = 20

        # For a plant: its latest entries (list_plant_observations for all of
        # them) and its state from the latest take.
        def plant_journal(feature)
          return {} unless feature.plant?
          entries = feature.plant_observations.includes(:user).reorder(observed_on: :desc, id: :desc).limit(JOURNAL_ENTRIES)
          state = feature.plant_observations.where.not(survival: nil).reorder(observed_on: :desc, id: :desc).first
          {
            journal: entries.map { |o| o.as_json.except(:photoUrl, :thumbUrl, :featureId) },
            journal_total: feature.plant_observations.count,
            state: state && { survival: state.survival, vigor: state.vigor, observed_on: state.observed_on.iso8601 }
          }
        end

        # For a plant: its size over the years (PlantGrowth::Projection), the
        # same as the editor's time strip and the 3D view draw it.
        def plant_growth(feature)
          return {} unless feature.plant?
          growth = PlantGrowth::Projection.new(feature).as_json
          growth ? { growth: } : {}
        end

        # For a plant: whether it stands where it should, as « Sa place » says
        # it in its panel: its hours of sun and what shades it, the winds it is open to.
        def plant_place(map, feature)
          return {} unless feature.plant?
          sun = Sun::PlantSun.around(map, feature).for(feature)
          wind = Wind::Shelter.new(map).for(feature)
          { sun:, wind_shelter: wind && wind[:winds] }.compact
        end

        # For a tree already on the land: how tall the relief's surface model
        # (LiDAR in Wallonia) sees it, to compare with or fill its height_m.
        def height_from_above(map, feature)
          return {} unless feature.kind == "existing_tree"
          heights = Relief::TreeHeights.new(map)
          height = heights.for_features([ feature ])[feature.id]
          height ? { height_from_above: { height_m: height, source: heights.source } } : {}
        end

        # For a pipe, ditch or swale: what it connects and the drop along it;
        # for a tank or a pond: the lines that leave it or reach it.
        def water_links(map, feature)
          return {} unless WaterLinks::Report.applies?(feature, map)
          { water_links: WaterLinks::Report.new(map, feature, editor: editor?).as_json.deep_transform_keys { _1.to_s.underscore } }
        end

        # For a water element: what it is for, when to use it, an example
        # (the card the person reads in the inspector and the picker).
        def element_guide(feature)
          return {} unless feature.layer == "water"
          guide = I18n.t("element_guides.water.#{feature.kind}", default: nil)
          guide.is_a?(Hash) ? { element_guide: guide } : {}
        end

        # For a pond, a basin, a wetland or a dry pond: where it will overflow.
        def overflow(map, feature)
          point = Relief::OverflowPoint.new(map, feature).call
          point ? { overflow: point.deep_transform_keys { _1.to_s.underscore } } : {}
        end

        # For a swale, a pond, a mound…: its check under real rain
        # (Earthworks::RainCheck), the task and the downpours noted since.
        def rain_check(feature)
          summary = Earthworks::RainCheck.summary(feature)
          summary ? { rain_check: summary } : {}
        end

        def summarize_result(data) = { feature_id: data[:id], layer: data.dig(:properties, "layer") }
    end
  end
end

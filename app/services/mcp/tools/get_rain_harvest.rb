module Mcp
  module Tools
    # What each roof of the map gives in a year and how to equip it: the
    # tank that suits it, the downspouts it needs and their diameter, and
    # whether the tanks it already feeds are too small, right or too big
    # (WaterLinks::RoofSizing, the same figures as the roof's inspector).
    class GetRainHarvest < Base
      arguments(
        properties: {
          map_id: { type: "integer", minimum: 1, description: :map_id }
        },
        required: %w[map_id]
      )
      hints

      def perform(map_id:)
        map = find_map!(map_id)
        roofs = WaterLinks::RoofSizing.new(map).all.map { |roof| roof.deep_transform_keys { _1.to_s.underscore } }
        {
          roofs:,
          total_annual_liters: roofs.sum { _1["annual_liters"] },
          total_tank_liters: roofs.sum { _1["tank_l"].to_i },
          rules: t("tools.get_rain_harvest.rules")
        }
      end

      private
        def summarize_result(data) = { roofs: data[:roofs].size }
    end
  end
end

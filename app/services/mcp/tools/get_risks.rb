module Mcp
  module Tools
    # « Risques extrêmes » of a map (Risks::Checkup), as the editor's
    # panel shows them: fire, frost, wind, heavy rain, overhead power lines
    # (networks: editors only, on request) and trees that could fall on a
    # building, each with where, why, what to do and who already went to look.
    class GetRisks < Base
      arguments(
        properties: {
          map_id: { type: "integer", minimum: 1, description: :map_id },
          include_networks: { type: "boolean", default: false, description: :include_networks }
        },
        required: %w[map_id]
      )
      hints

      def perform(map_id:, include_networks: false)
        map = find_map!(map_id)
        networks = networks_visible?(include_networks)
        json = Risks::Checkup.new(map, include_networks: networks).as_json
        {
          items: json[:items].map { _1.deep_transform_keys { |key| key.to_s.underscore } },
          counts: json[:counts],
          to_look_at: json[:to_look_at],
          networks_included: networks,
          panel_url: "#{map_url(map)}?panel=risks"
        }
      end

      private
        def summarize_result(data) = { risks: data[:items].size }
    end
  end
end

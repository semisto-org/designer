module Mcp
  module Tools
    # « Diagnostic du jardin » of a map (GardenDiagnosis), as its page shows
    # it: what to correct before planting, what to keep an eye on, what is
    # already well thought out. Overhead lines for editors who ask; on the free
    # plan the dangers in full and the other remarks by subject and number.
    class GetDiagnosis < Base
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
        json = GardenDiagnosis.new(map, include_networks: networks).as_json
        {
          complete: json[:entitled],
          read_at: json[:readAt],
          remarks: json[:remarks].map { snake(_1) },
          other_subjects: json[:locked],
          good_points: json[:goodPoints],
          beds: json[:plan][:beds],
          networks_included: networks,
          page_url: "#{map_url(map)}/diagnosis"
        }
      end

      private
        def snake(hash) = hash.deep_transform_keys { |key| key.to_s.underscore }

        def summarize_result(data) = { remarks: data[:remarks].size }
    end
  end
end

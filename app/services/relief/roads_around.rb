# The roads around a map's terrain for the 3D relief (GET …/relief/roads):
# `roads`, OpenStreetMap's centre lines (Providers::Roads), and `edges`, the
# measured edges of the carriageways where the region publishes them
# (Providers::RoadEdges), from which the browser takes their true width.
module Relief
  class RoadsAround
    def initialize(map)
      @map = map
    end

    def self.available? = Providers::Roads.build.available?

    # The JSON answer; nil before the terrain is imported.
    def call
      return nil unless bounds

      provider = Providers::Roads.build
      roads = provider.within(**bounds)
      lines = roads.any? ? edges : nil
      { available: true, attribution: [ provider.attribution, (edge_provider.attribution if lines.present?) ].compact,
        roads: roads.map(&:as_json), edges: lines || [] }
    rescue Providers::Roads::Unavailable => e
      { available: false, retry: e.is_a?(Providers::Roads::Busy), attribution: [], roads: [], edges: [] }
    end

    # Ask ahead of time (BuildingsWarmJob); raises when the provider does.
    def warm
      provider = Providers::Roads.build
      edges if bounds && provider.available? && provider.within(**bounds).any?
    end

    private
      def bounds = @bounds ||= @map.terrain&.ready? && @map.terrain.bounds

      def edge_provider = @edge_provider ||= Providers::RoadEdges.for(@map.region)

      def edges
        edge_provider&.within(**bounds)
      rescue Providers::RoadEdges::Unavailable => e
        Rails.logger.warn("[road_edges] #{@map.region&.key}: #{e.message}")
        nil
      end
  end
end

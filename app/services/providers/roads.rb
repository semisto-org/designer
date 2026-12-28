# The roads, tracks and paths around a map, for the 3D relief and the MCP,
# behind a small stable interface:
#
#   roads = Providers::Roads.build
#   roads.available?                              # false when ROADS_PROVIDER=none
#   roads.within(south:, west:, north:, east:)    # => [Road, ...]
#
# Centre lines from OpenStreetMap (ODbL) through the Overpass API. `nodes`
# are OpenStreetMap's, one per point: two roads meet where they share one.
# A road runs whole, past the extent asked for.
#
# Configured by ENV:
# - ROADS_PROVIDER: overpass (default) | none
# - OVERPASS_URL: the interpreter endpoint (defaults to the public instance)
module Providers
  class Roads
    class Unavailable < StandardError; end
    # Asking again a little later usually works.
    class Busy < Unavailable; end

    Road = Data.define(:id, :kind, :name, :ref, :points, :nodes, :width, :lanes, :oneway, :surface, :maxspeed, :bridge, :tunnel) do
      def as_json(*) = to_h
    end

    ATTRIBUTION = Overpass::ATTRIBUTION
    # From the widest to the narrowest; anything else (steps, platforms,
    # roads not built yet) is left out.
    KINDS = %w[motorway trunk primary secondary tertiary unclassified residential living_street road busway service
               pedestrian track cycleway bridleway footway path].freeze

    def self.build(env = ENV)
      name = env.fetch("ROADS_PROVIDER", "overpass").to_s.strip.downcase
      new(name == "overpass" ? Overpass.new(env["OVERPASS_URL"]) : nil)
    end

    def initialize(overpass)
      @overpass = overpass
    end

    def available? = !@overpass.nil?

    def attribution = ATTRIBUTION

    def within(south:, west:, north:, east:)
      raise Unavailable, "not configured" unless available?

      box = Overpass.box(south:, west:, north:, east:)
      raise Unavailable, "extent too large" if Overpass.too_large?(box)

      @overpass.rows("map_data/roads/v1", box, %(way["highway"](#{box.join(",")});out geom qt;)) { |element| parse(element)&.to_h }
               .map { |row| Road.new(**row.symbolize_keys) }
    rescue Overpass::Busy => e
      raise Busy, e.message
    end

    private
      def parse(element)
        tags = element["tags"] || {}
        kind = tags["highway"].to_s.delete_suffix("_link")
        return nil unless KINDS.include?(kind)
        # Squares drawn as surfaces, and pavements and crossings along a road already there.
        return nil if tags["area"] == "yes" || %w[sidewalk crossing].include?(tags["footway"])

        pairs = Array(element["geometry"]).zip(Array(element["nodes"])).select { |point, _| point && point["lon"] }
        return nil if pairs.size < 2

        Road.new(
          id: "w#{element["id"]}", kind:, name: tags["name"].presence, ref: tags["ref"].presence,
          points: pairs.map { |point, _| [ point["lon"].to_f.round(7), point["lat"].to_f.round(7) ] },
          nodes: pairs.map(&:last),
          width: number(tags["width"], 0.5..40), lanes: number(tags["lanes"], 1..10)&.to_i,
          # -1: against the direction it is drawn in.
          oneway: { "yes" => 1, "1" => 1, "true" => 1, "-1" => -1 }[tags["oneway"]] || (tags["junction"] == "roundabout" ? 1 : 0),
          surface: tags["surface"].presence, maxspeed: number(tags["maxspeed"], 5..130)&.to_i,
          bridge: tags.fetch("bridge", "no") != "no", tunnel: tags.fetch("tunnel", "no") != "no"
        )
      end

      # "5.5", "5,5 m", "30" → a number in range; miles and words → nil.
      def number(value, range)
        match = value.to_s.strip.match(/\A(\d+(?:[.,]\d+)?)\s*m?\z/)
        found = match && match[1].tr(",", ".").to_f
        found if found && range.cover?(found)
      end
  end
end

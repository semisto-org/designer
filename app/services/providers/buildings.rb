# Building footprints around a map, for the 3D relief (clean extruded
# volumes instead of roofs melted into the terrain mesh), behind a small
# stable interface:
#
#   buildings = Providers::Buildings.build
#   buildings.available?                         # false when BUILDINGS_PROVIDER=none
#   buildings.within(south:, west:, north:, east:) # => [Building, ...]
#
# The footprints come from OpenStreetMap (ODbL) through the Overpass API.
# OSM is nearly complete on our regions: Wallonia (PICC import), Flanders
# (GRB), France (cadastre) and Luxembourg (ACT) were imported building by
# building. Heights are rarely tagged: the browser measures them on the
# region's surface model when there is one, and falls back to the tags here
# (`height`, `building:levels`) otherwise.
#
# Configured by ENV:
# - BUILDINGS_PROVIDER: overpass (default) | none
# - OVERPASS_URL: the interpreter endpoint (defaults to the public instance)
#
# The public Overpass asks for modest use: answers are cached a month per
# extent, and a page asks once per terrain version.
module Providers
  class Buildings
    class Unavailable < StandardError; end
    # OpenStreetMap did not answer this time (busy, timed out, rate limited,
    # or already being asked for the same extent): asking again a little
    # later usually works, unlike a provider switched off or a city-sized
    # extent.
    class Busy < Unavailable; end

    Building = Data.define(:id, :kind, :rings, :height, :min_height, :levels) do
      def as_json(*) = { id:, kind:, rings:, height:, minHeight: min_height, levels: }
    end

    ATTRIBUTION = Overpass::ATTRIBUTION
    SKIPPED = %w[no construction proposed demolished razed abandoned].freeze

    def self.build(env = ENV)
      name = env.fetch("BUILDINGS_PROVIDER", "overpass").to_s.strip.downcase
      return new(nil) unless name == "overpass"

      new(Overpass.new(env["OVERPASS_URL"]))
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

      bbox = box.join(",")
      query = %((way["building"](#{bbox});relation["building"]["type"="multipolygon"](#{bbox}););out geom qt;)
      @overpass.rows("map_data/buildings/v1", box, query) { |element| parse(element)&.to_h }
               .map { |row| Building.new(**row.symbolize_keys) }
    rescue Overpass::Busy => e
      raise Busy, e.message
    end

    private
      def parse(element)
        tags = element["tags"] || {}
        kind = tags["building"].to_s
        return nil if SKIPPED.include?(kind)

        rings = case element["type"]
        when "way" then [ ring(element["geometry"]) ]
        when "relation"
          # Only closed outer ways: stitching split rings is not worth it for
          # the handful of multipolygon buildings around a garden.
          (element["members"] || []).select { |m| m["role"] == "outer" }.map { |m| ring(m["geometry"]) }
        else []
        end.compact
        return nil if rings.empty?

        Building.new(
          id: "#{element["type"][0]}#{element["id"]}", kind:, rings:,
          height: metres(tags["height"]),
          min_height: metres(tags["min_height"]),
          levels: integer(tags["building:levels"])
        )
      end

      # A closed ring of at least three distinct points, [lng, lat] rounded to 7 decimals.
      def ring(geometry)
        points = Array(geometry).filter_map { |p| p && p["lon"] && [ p["lon"].to_f.round(7), p["lat"].to_f.round(7) ] }
        return nil if points.size < 4 || points.first != points.last

        points
      end

      # "12", "12 m", "12.5m" → 12.0; feet and nonsense → nil.
      def metres(value)
        match = value.to_s.strip.match(/\A(\d+(?:[.,]\d+)?)\s*(m)?\z/)
        number = match && match[1].tr(",", ".").to_f
        number if number&.between?(0.5, 400)
      end

      def integer(value)
        number = Integer(value.to_s.strip, exception: false)
        number if number&.between?(1, 120)
      end
  end
end

# Moves a public snapshot's place sideways (MapPublication option
# `hide_place`, Eric, 3 December 2026): every longitude of the plan, its
# boundary, centre and frame, the elements drawn and the plants growing,
# shifts by the same 12 to 35 km east or west. Shapes, areas and distances
# stay exact (the latitude does not move, so neither does the scale nor the
# sun's path), only the place cannot be found from the published data.
# A new shift is drawn at each publication.
module Collab
  class PlaceVeil
    MIN_KM = 12
    MAX_KM = 35
    # Keys holding GeoJSON-style positions, nested at any depth.
    POSITION_KEYS = %w[coordinates ring center].freeze

    def initialize(shift_km: nil, random: Random.new)
      km = shift_km || (MIN_KM + random.rand * (MAX_KM - MIN_KM)) * (random.rand < 0.5 ? -1 : 1)
      @km = km
    end

    def apply!(snapshot)
      latitude = snapshot.dig("map", "center", 1) || 50.0
      @shift = @km / (111.32 * Math.cos(latitude.to_f * Math::PI / 180))
      %w[map features growth].each { |key| snapshot[key] = walk(snapshot[key]) }
      snapshot
    end

    private
      def walk(value, key = nil)
        case value
        when Hash then value.to_h { |k, v| [ k, move(k.to_s, v) ] }
        when Array then value.map { |v| walk(v, key) }
        else value
        end
      end

      def move(key, value)
        return shift_bbox(value) if key == "bbox" && value.is_a?(Array) && value.size == 4
        return value.is_a?(Numeric) ? value + @shift : value if key == "lng"
        return positions(value) if POSITION_KEYS.include?(key)
        walk(value, key)
      end

      # [lng, lat] at any nesting depth (a point, a line, a polygon's rings…).
      def positions(value)
        return value unless value.is_a?(Array)
        return [ value[0] + @shift, *value[1..] ] if value.size >= 2 && value[0].is_a?(Numeric) && value[1].is_a?(Numeric)
        value.map { |v| positions(v) }
      end

      def shift_bbox(box)
        return box unless box.all?(Numeric)
        [ box[0] + @shift, box[1], box[2] + @shift, box[3] ]
      end
  end
end

class GardenDiagnosis
  # How low a spot lies on the land: its height between the lowest (0) and
  # the highest point (1) inside the outline, from the map's relief.
  class Ground
    def initialize(map)
      @terrain = map.terrain if map.terrain&.ready? && map.terrain.grid.attached?
    end

    def drop_m = @terrain&.stats&.dig("drop")

    def share_at(lng, lat)
      return nil unless drop_m.to_f.positive?
      @heights ||= Relief::Heights.new(@terrain)
      height = @heights.at(lng, lat)
      height && ((height - @terrain.stats["z_min"]) / drop_m).clamp(0.0, 1.0)
    end
  end
end

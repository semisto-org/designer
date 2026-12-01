# Distances between a candidate's town and a team's places, as the crow
# flies. Rounded to ROUND_KM on anything a stranger reads, like the plants
# shared between gardeners (SharedPlantings): a place cannot be pinned down.
module Internships
  module Distance
    ROUND_KM = 5
    EARTH_KM = 6371.0

    module_function

    # Both points as [lng, lat]; kilometres, nil when one is missing.
    def km(from, to)
      return nil if from.nil? || to.nil? || from.any?(&:nil?) || to.any?(&:nil?)
      lng1, lat1 = from.map { _1.to_f * Math::PI / 180 }
      lng2, lat2 = to.map { _1.to_f * Math::PI / 180 }
      a = Math.sin((lat2 - lat1) / 2)**2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lng2 - lng1) / 2)**2
      2 * EARTH_KM * Math.asin(Math.sqrt(a))
    end

    def rounded_km(from, to)
      d = km(from, to)
      d && [ (d / ROUND_KM).round * ROUND_KM, ROUND_KM ].max
    end
  end
end

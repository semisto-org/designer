class GardenDiagnosis
  # Where a tree still to plant could stand so that every bed of the kitchen
  # garden keeps its sun: the nearest spot, tried in sixteen directions, that
  # stays on the land, clear of buildings, water, beds, paths and of the
  # crowns around it, and leaves each bed its six hours at that moment. nil
  # when the shade comes from something one does not move (a building, a tree
  # already there or planted) or when no spot does it. It is an idea to go and
  # look at: reading the diagnosis again after the move checks all the rest.
  class BetterSpot
    DISTANCES_M = [ 4, 6, 8, 10, 12, 15, 18, 22, 26, 30 ].freeze
    DIRECTIONS = 16
    CLEAR_M = { "building" => 5.0, "wall" => 1.5, "water" => 2.0, "bed" => 1.5, "path" => 1.0, "line" => 8.0 }.freeze
    M = Sun::PlantSun::METERS_PER_DEGREE

    def initialize(map, sun:, plan:, blocker_id:, moment:)
      @map = map
      @sun = sun
      @plan = plan
      @blocker_id = blocker_id
      @moment = moment
    end

    def call
      return nil unless tree && @map.boundary
      DISTANCES_M.each do |distance|
        DIRECTIONS.times do |step|
          bearing = step * 2 * Math::PI / DIRECTIONS
          lng, lat = tree[:lng] + Math.sin(bearing) * distance / (M * squeeze), tree[:lat] + Math.cos(bearing) * distance / M
          next unless free?(lng, lat)
          hours = @plan.beds.to_h { |bed| [ bed.id, sun_of(bed, lng, lat) ] }
          next unless hours.values.all? { _1 >= Sun::PlantSun::FULL_SUN }
          return answer(lng, lat, distance, step, hours)
        end
      end
      nil
    end

    private
      def rows = @sun.growing[:plants]

      def tree
        return @tree if defined?(@tree)
        row = rows.find { _1[:id] == @blocker_id }
        @tree = row && !row[:existing] && !row[:draft] && row[:plantedOn].nil? && !row[:plantedLongAgo] ? row : nil
      end

      def squeeze = @squeeze ||= Math.cos(tree[:lat] * Math::PI / 180)

      def sun_of(bed, lng, lat)
        @sun.spot(*bed.point, moved: { id: tree[:id], lng:, lat: }, keys: [ @moment ])[:hours].values.first
      end

      def spread(row)
        date = @sun.moments.to_h.fetch(@moment)
        Relief::GrowingPlants.size_at(row, target: date, today: @sun.moments.first.last)&.dig(:spread).to_f
      end

      def free?(lng, lat)
        own = (@own ||= spread(tree)) / 2
        return false if neighbours.any? { |x, y, radius| Math.hypot((x - lng) * M * squeeze, (y - lat) * M) < (own + radius) * 0.8 }
        point = GeoJsonGeometry::FACTORY.point(lng, lat)
        return false unless @map.boundary.contains?(point)
        obstacles.none? { |geometry, clear| geometry.distance(planar(lng, lat)) < clear }
      end

      def neighbours
        @neighbours ||= rows.reject { _1[:id] == tree[:id] || _1[:draft] }.map { [ _1[:lng], _1[:lat], spread(_1) / 2 ] }
      end

      PLANAR = RGeo::Geos.factory(srid: 0)

      # Everything in metres around the tree, to measure plain distances.
      def planar(lng, lat) = PLANAR.point((lng - tree[:lng]) * M * squeeze, (lat - tree[:lat]) * M)

      def obstacles
        @obstacles ||= @plan.as_json[:shapes].filter_map do |shape|
          clear = CLEAR_M[shape[:group]] or next
          flat = flatten(shape[:geometry]) or next
          [ flat, clear ]
        end
      end

      def flatten(geojson)
        points = ->(line) { line.map { |lng, lat| planar(lng, lat) } }
        case geojson["type"]
        when "Point" then planar(*geojson["coordinates"])
        when "LineString" then PLANAR.line_string(points.(geojson["coordinates"]))
        when "Polygon" then PLANAR.polygon(PLANAR.linear_ring(points.(geojson["coordinates"].first)))
        end
      rescue RGeo::Error::RGeoError
        nil
      end

      def answer(lng, lat, distance, step, hours)
        { id: tree[:id], name: tree[:ownName] || tree[:name], lng: lng.round(7), lat: lat.round(7), from: [ tree[:lng], tree[:lat] ], distance_m: distance,
          direction: Sun::PlantSun::COMPASS[(step * 360.0 / DIRECTIONS / 45).round % 8], hours:,
          lock_version: @map.features.where(id: tree[:id]).pick(:lock_version) }
      end
  end
end

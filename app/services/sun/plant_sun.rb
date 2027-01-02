module Sun
  # How many hours of direct sun a plant of the map gets, over a year and
  # per day in the growing season, today and as the garden grows (years 5,
  # 15 and 30 of the design), for the plant's sheet (« Son soleil ») and
  # for the AI (get_site_data, topic sun, `plants`). Michael, 2026-12-04,
  # after Eric: « pour chaque plante, son nombre d'heures ensoleillées par
  # an », to know whether it stands where it can fruit.
  #
  # What hides the sun from the plant, seen from the top of its crown (seven
  # tenths of its height that year, the fruiting wood):
  #
  # - the terrain's horizon (PVGIS, the hills and valley sides around), when
  #   PVGIS answers; else a flat horizon;
  # - the other plants of the design and the trees already on the land, at
  #   their size that year (Relief::GrowingPlants, the 3D view's growth): a
  #   deciduous crown only while it is in leaf (May to October), an
  #   evergreen or marcescent one all year;
  # - the hedges and windbreaks at their height that year (HedgeGrowth);
  # - the buildings and walls drawn on the map, at their height.
  #
  # The relief between the plants is taken as flat, crowns as solid
  # cylinders and the sun as the 21st of each month, so the figures are a
  # model: the sheet asks the person to go and look at the spot.
  #
  # « Plein soleil » is six hours of direct sun a day or more over April to
  # September, « mi-ombre » three to six, « ombre » under three (the usual
  # nursery reading). A sun-loving fruit tree under four hours a day will
  # hardly fruit there.
  #
  #   sun = Sun::PlantSun.new(map)
  #   sun.for(feature)
  #   # => { at_years: [{ key: "today" | 5 | 15 | 30, date:, season_hours_per_day:, year_hours:, open_year_hours:, height_m: } | nil],
  #   #      detail: { key:, months: [{ month:, hours: }], blockers: [{ id:, name:, kind:, direction:, distance_m:, height_m:, season_hours_per_day: }] },
  #   #      light:, exposures:, fit:, horizon: "terrain" | "flat", sources: }
  class PlantSun
    YEARS = [ 5, 15, 30 ].freeze
    DETAIL_YEAR = 15
    STEP = 4 # minutes between sun samples
    BIN = 2 # degrees of azimuth per horizon bin
    SEASON = (4..9).freeze
    LEAFY = (5..10).freeze
    REACH_M = 80
    TOP_SHARE = 0.7
    MIN_POINT_M = 0.5
    SPOT_M = 0.5
    SAMPLE_M = 2.0
    BUILDING_KINDS = %w[building shed shelter greenhouse fruit_store poultry_house].freeze
    LOW_BUILDINGS = %w[shed greenhouse fruit_store poultry_house shelter].freeze
    WALL_DEFAULT_M = 1.0
    METERS_PER_DEGREE = 111_320.0
    COMPASS = %w[N NE E SE S SW W NW].freeze
    FULL_SUN = 6.0
    HALF_SHADE = 3.0
    HORIZON_RETRY = 10.minutes

    Obstacle = Data.define(:id, :name, :kind, :x, :y, :radius, :top, :leafy_only)

    # The calculator for one plant's own sheet. An AI's draft counts as if it
    # stood there, alone among the drafts: « is this a good place? » is the
    # question it raises.
    def self.around(map, feature, **)
      return new(map, **) unless feature.status == "draft"

      growing = Relief::GrowingPlants.new(map, drafts: true).as_json
      new(map, growing: growing.merge(plants: growing[:plants].reject { _1[:draft] && _1[:id] != feature.id }), **)
    end

    def initialize(map, growing: nil, provider: nil, today: Date.current)
      @map = map
      @growing = growing
      @provider = provider
      @today = today
    end

    # The sun of one plant point, or nil when it is not a plant drawn on the map.
    def for(feature)
      row = rows_by_id[feature.id]
      return nil unless row

      lines = targets.map { |key, date| at(row, key, date) }
      main = lines.compact.find { _1[:key] == DETAIL_YEAR } || lines.compact.last
      detail = main && detail(row, main[:key], targets.to_h.fetch(main[:key]))
      exposures = row[:exposures] || []
      season = main&.dig(:season_hours_per_day)
      {
        at_years: lines,
        detail:,
        light: season && light(season),
        exposures:,
        fit: season && fit(exposures, season),
        horizon: horizon ? "terrain" : "flat",
        sources:
      }
    end

    # Every plant point of the design with its sun, for the AI: the least
    # sunny first, so the plants that may stand in the wrong place lead.
    def plants(limit: 150)
      list = growing[:plants].reject { _1[:existing] || _1[:draft] }.filter_map do |row|
        lines = targets.map { |key, date| at(row, key, date) }.compact
        main = lines.find { _1[:key] == DETAIL_YEAR } || lines.last
        next unless main

        exposures = row[:exposures] || []
        blocker = detail(row, main[:key], targets.to_h.fetch(main[:key]))[:blockers].first
        {
          id: row[:id], name: row[:ownName] || row[:name], number: row[:number],
          hours_per_day: lines.to_h { [ _1[:key] == "today" ? "today" : "year_#{_1[:key]}", _1[:season_hours_per_day] ] },
          year_hours: main[:year_hours], at: main[:key] == "today" ? "today" : "year_#{main[:key]}",
          light: light(main[:season_hours_per_day]), exposures:, fit: fit(exposures, main[:season_hours_per_day]),
          main_shade: blocker&.slice(:id, :name, :kind, :direction, :distance_m, :season_hours_per_day)
        }.compact
      end
      sorted = list.sort_by { [ _1[:hours_per_day].values.last || 99, _1[:id] ] }
      { count: sorted.size, listed: [ sorted.size, limit ].min, horizon: horizon ? "terrain" : "flat", plants: sorted.first(limit) }
    end

    # The plants and hedges this reading grows, and the moments it looks at:
    # [[ "today", date ], [ 5, date ], …] (garden diagnosis, GardenDiagnosis::Plan).
    def growing = @growing ||= Relief::GrowingPlants.new(@map).as_json

    def moments = targets

    # The sun of a bare spot (a bed of the kitchen garden), SPOT_M above the
    # ground: { hours: { "today" => 7.0, "year_5" => 6.8, … }, main_shade: … }.
    # `moved`: the same with one plant standing elsewhere, { id:, lng:, lat: };
    # `keys`: only some of the moments.
    def spot(lng, lat, moved: nil, keys: nil)
      row = { id: nil, lng:, lat: }
      wanted = keys ? targets.select { keys.include?(_1.first) } : targets
      counts = wanted.to_h { |key, date| [ key, count!(row, date, SPOT_M, moved:) ] }
      main = counts[DETAIL_YEAR] || counts.values.last
      {
        hours: counts.to_h { |key, count| [ key == "today" ? "today" : "year_#{key}", (count[:season] / 60.0 / season_days).round(1) ] },
        main_shade: main && blockers(row, main).first
      }
    end

    private
      def rows_by_id = @rows_by_id ||= growing[:plants].reject { _1[:existing] }.index_by { _1[:id] }

      # « today » and the design's years 5, 15, 30 (from its year 0, as the 3D view's slider).
      def targets
        @targets ||= begin
          origin = Date.iso8601(growing[:origin]) rescue @today
          [ [ "today", @today ] ] + YEARS.map { |year| [ year, origin + (year * 365.25).round ] }.reject { |_, date| date < @today }
        end
      end

      def at(row, key, date)
        own = Relief::GrowingPlants.size_at(row, target: date, today: @today)
        return nil unless own

        z0 = [ own[:height] * TOP_SHARE, MIN_POINT_M ].max
        counts = count(row, date, z0)
        {
          key:, date: date.iso8601, height_m: own[:height].round(1),
          season_hours_per_day: (counts[:season] / 60.0 / season_days).round(1),
          year_hours: (counts[:year] / 60.0).round,
          open_year_hours: (open_minutes / 60.0).round
        }
      end

      def detail(row, key, date)
        own = Relief::GrowingPlants.size_at(row, target: date, today: @today)
        z0 = [ own[:height] * TOP_SHARE, MIN_POINT_M ].max
        counts = count(row, date, z0)
        { key:, date: date.iso8601, months: counts[:months].map.with_index(1) { |minutes, month| { month:, hours: (minutes / 60.0).round } }, blockers: blockers(row, counts) }
      end

      # What takes the most season sun from the point, the worst first.
      def blockers(row, counts)
        counts[:lost].sort_by { -_2 }.first(3).filter_map do |index, minutes|
          obstacle = counts[:obstacles][index]
          hours = (minutes / 60.0 / season_days).round(1)
          next if hours < 0.1

          dx, dy = obstacle.x - xy(row)[0], obstacle.y - xy(row)[1]
          { id: obstacle.id, name: obstacle.name, kind: obstacle.kind, direction: compass(dx, dy),
            distance_m: Math.hypot(dx, dy).round, height_m: obstacle.top.round(1), season_hours_per_day: hours }
        end
      end

      # Minutes of direct sun at the plant's point: over the year, over the
      # season, per month, and the season minutes each obstacle takes away.
      def count(row, date, z0)
        @counts ||= {}
        @counts[[ row[:id], date ]] ||= count!(row, date, z0)
      end

      def count!(row, date, z0, moved: nil)
        here = xy(row)
        obstacles = obstacles_at(date).reject { _1.id == row[:id] }
        if moved
          x, y = to_xy(moved[:lng], moved[:lat])
          obstacles = obstacles.map { |one| one.id == moved[:id] ? one.with(x:, y:) : one }
        end
        bins = { true => horizon_bins(obstacles, here, z0, leafy: true), false => horizon_bins(obstacles, here, z0, leafy: false) }
        year = season = 0
        months = Array.new(12, 0)
        lost = Hash.new(0)
        sun_samples.each do |month, azimuth, elevation, weight|
          next if horizon && elevation <= horizon.height_at(azimuth)

          height, index = bins[LEAFY.cover?(month)][(azimuth / BIN).floor % (360 / BIN)]
          if height && elevation <= height
            lost[index] += weight if SEASON.cover?(month)
            next
          end
          year += weight
          months[month - 1] += weight
          season += weight if SEASON.cover?(month)
        end
        { year:, season:, months:, lost:, obstacles: }
      end

      # For each azimuth bin, the highest obstacle seen from the point (degrees) and which one.
      def horizon_bins(obstacles, here, z0, leafy:)
        bins = Array.new(360 / BIN)
        obstacles.each_with_index do |obstacle, index|
          next if obstacle.leafy_only && !leafy
          next if obstacle.top <= z0

          dx, dy = obstacle.x - here[0], obstacle.y - here[1]
          d = Math.hypot(dx, dy)
          next if d > REACH_M + obstacle.radius

          gap = [ d - obstacle.radius, 0.3 ].max
          elevation = Math.atan2(obstacle.top - z0, gap) * 180 / Math::PI
          half = d > obstacle.radius ? Math.asin(obstacle.radius / d) * 180 / Math::PI : 180.0
          half = [ half, BIN / 2.0 ].max
          bearing = Math.atan2(dx, dy) * 180 / Math::PI
          ((bearing - half) / BIN).floor.upto(((bearing + half) / BIN).floor) do |k|
            slot = k % (360 / BIN)
            bins[slot] = [ elevation, index ] if bins[slot].nil? || bins[slot][0] < elevation
          end
        end
        bins
      end

      def obstacles_at(date)
        @obstacles ||= {}
        @obstacles[date] ||= plant_obstacles(date) + hedge_obstacles(date) + building_obstacles
      end

      def plant_obstacles(date)
        growing[:plants].reject { _1[:draft] }.flat_map do |row|
          size = Relief::GrowingPlants.size_at(row, target: date, today: @today)
          next [] unless size && size[:height].to_f > MIN_POINT_M

          spots, radius = crown_spots(row, size[:spread].to_f)
          spots.map do |x, y|
            Obstacle.new(id: row[:id], name: row[:ownName] || row[:name], kind: row[:existing] ? "existing_tree" : "plant", x:, y:,
                         radius:, top: size[:height].to_f, leafy_only: row[:foliage].blank? || row[:foliage] == "deciduous")
          end
        end
      end

      # A crown is a disc at the plant's foot; an espalier, a thin screen along its wires.
      def crown_spots(row, spread)
        x, y = xy(row)
        depth = PlantGrowth::Curve::ESPALIER_DEPTH / 2
        return [ [ [ x, y ] ], [ spread / 2, 0.2 ].max ] unless row[:training] == "espalier" && spread / 2 > depth

        angle = (row[:bearing] || PlantGrowth::Curve::ESPALIER_BEARING) * Math::PI / 180
        reach = spread / 2 - depth
        steps = (reach / depth).ceil
        spots = (-steps..steps).map { |i| [ x + Math.sin(angle) * reach * i / steps, y + Math.cos(angle) * reach * i / steps ] }
        [ spots, depth ]
      end

      def hedge_obstacles(date)
        growing[:hedges].reject { _1[:draft] }.flat_map do |hedge|
          size = Relief::GrowingPlants.hedge_size_at(hedge, target: date, today: @today)
          next [] unless size && size[:height].to_f > MIN_POINT_M

          along(hedge[:line]).map do |x, y|
            Obstacle.new(id: hedge[:id], name: hedge[:name] || hedge[:label], kind: hedge[:kind], x:, y:,
                         radius: [ size[:width].to_f / 2, 0.3 ].max, top: size[:height].to_f, leafy_only: hedge[:kind] != "windbreak")
          end
        end
      end

      def building_obstacles
        @building_obstacles ||= @map.features.active.in_design.where(kind: BUILDING_KINDS + [ "wall" ]).flat_map do |feature|
          props = feature.properties.to_h
          next [] if feature.removed?

          geojson = feature.geometry_geojson.to_h
          lines = case geojson["type"]
          when "Polygon" then [ geojson["coordinates"].first ]
          when "MultiPolygon" then geojson["coordinates"].map(&:first)
          when "LineString" then [ geojson["coordinates"] ]
          when "MultiLineString" then geojson["coordinates"]
          else []
          end
          top = building_height(feature.kind, props)
          name = feature.name.presence || I18n.t("editor.kinds.#{feature.kind}", default: feature.kind)
          lines.flat_map { |line| along(line) }.map do |x, y|
            Obstacle.new(id: feature.id, name:, kind: feature.kind, x:, y:, radius: 0.5, top:, leafy_only: false)
          end
        end
      end

      def building_height(kind, props)
        height = Float(props["height_m"], exception: false)
        return height if height&.positive?
        return WALL_DEFAULT_M if kind == "wall"

        floors = Float(props["floors"], exception: false)
        return floors * 3 + 1.5 if floors&.positive?

        LOW_BUILDINGS.include?(kind) ? 3.0 : 7.0
      end

      # Points every SAMPLE_M along a line of [lng, lat], in local metres.
      def along(coords)
        points = Array(coords).filter_map { |lng, lat| lng && lat && to_xy(lng.to_f, lat.to_f) }
        return points if points.size < 2

        points.each_cons(2).flat_map do |(ax, ay), (bx, by)|
          steps = [ (Math.hypot(bx - ax, by - ay) / SAMPLE_M).ceil, 1 ].max
          (0...steps).map { |k| [ ax + (bx - ax) * k / steps, ay + (by - ay) * k / steps ] }
        end + [ points.last ]
      end

      def xy(row) = to_xy(row[:lng].to_f, row[:lat].to_f)

      def to_xy(lng, lat)
        lng0, lat0 = origin
        [ (lng - lng0) * METERS_PER_DEGREE * Math.cos(lat0 * Math::PI / 180), (lat - lat0) * METERS_PER_DEGREE ]
      end

      def origin
        @origin ||= begin
          point = @map.center || @map.boundary&.centroid
          point ? [ point.x, point.y ] : (growing[:plants].first&.values_at(:lng, :lat) || [ 0.0, 0.0 ])
        end
      end

      # The sun every STEP minutes on the 21st of each month, weighted by the month's days:
      # [month, azimuth, elevation, minutes].
      def sun_samples
        @sun_samples ||= begin
          lng, lat = origin
          (1..12).flat_map do |month|
            date = Date.new(@today.year, month, 21)
            days = Time.days_in_month(month, @today.year)
            (0...(24 * 60)).step(STEP).filter_map do |start|
              sun = SolarPosition.at(lat:, lng:, date:, solar_hours: (start + STEP / 2.0) / 60.0)
              [ month, sun.azimuth, sun.elevation, STEP * days ] if sun.elevation.positive?
            end
          end
        end
      end

      def open_minutes = @open_minutes ||= sun_samples.sum { _4 }

      def season_days = @season_days ||= SEASON.sum { Time.days_in_month(_1, @today.year) }

      def horizon
        return @horizon if defined?(@horizon)

        # When PVGIS did not answer, the sheets that follow count on a flat
        # horizon for a while instead of each waiting for it again.
        down = "sun/plant_sun/horizon_down/#{@map.id}"
        return @horizon = nil if Rails.cache.read(down)

        value = Sun::MapReport.new(@map, provider: @provider).horizon
        Rails.cache.write(down, true, expires_in: HORIZON_RETRY) if value == :upstream_error
        @horizon = value && !value.is_a?(Symbol) ? HorizonProfile.new(value.profile) : nil
      rescue StandardError => error
        Rails.logger.info("[sun] no horizon for map #{@map.id}: #{error.class}")
        @horizon = nil
      end

      def light(hours)
        hours >= FULL_SUN ? "full_sun" : hours >= HALF_SHADE ? "half_shade" : "shade"
      end

      # Whether that sun suits what the catalogue says the plant needs.
      def fit(exposures, hours)
        set = exposures.to_set
        return "unknown" if set.empty?
        return hours > FULL_SUN ? "too_sunny" : "good" if set == Set["shade"]
        return "good" if hours >= FULL_SUN || (hours >= HALF_SHADE && set.include?("partial-shade")) || set.include?("shade")
        return "short" if set == Set["sun"] && hours >= 4

        "too_shady"
      end

      def compass(dx, dy)
        COMPASS[((Math.atan2(dx, dy) * 180 / Math::PI % 360 + 22.5) / 45).floor % 8]
      end

      def sources
        list = [ { key: "noaa", publisher: "NOAA", title: "Solar Calculator (Meeus)", url: "https://gml.noaa.gov/grad/solcalc/calcdetails.html" } ]
        list << { key: "pvgis", publisher: "European Commission, Joint Research Centre", title: "PVGIS 5.3 horizon", url: Sun::MapReport::PVGIS_URL } if horizon
        list
      end
  end
end

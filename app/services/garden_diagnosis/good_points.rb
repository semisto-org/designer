class GardenDiagnosis
  # « Ce qui est déjà très bien »: what the plan already gets right, each said
  # with the reason it matters. Three at most, the ones about this place first.
  class GoodPoints
    SHOWN = 3
    NEAR_DOOR_M = 25.0
    SOON_YEARS = 5
    LOW_SHARE = 0.3
    STRATA_FROM = 4

    def initialize(map, sun:, plan:, today: Date.current, observed: nil)
      @map = map
      @sun = sun
      @plan = plan
      @today = today
      @observed = observed
    end

    def all = [ hedge, pond, near_door, sunny_beds, strata, measured_soil ].compact.first(SHOWN)

    private
      def point(key, **) = { key:, title: I18n.t("diagnosis.good.#{key}.title"), why: I18n.t("diagnosis.good.#{key}.why", **) }

      def hedge
        trees = Wind::Shelter.new(@map, climate: @observed, on: @today).trees(limit: 200)[:trees]
        now = trees.count { _1[:sheltered].any? }
        return point("hedge_now", count: now) if now.positive?
        soon = trees.select { |tree| tree[:exposed].any? { |wind| wind[:sheltered_from] && wind[:sheltered_from][:year] <= @today.year + SOON_YEARS } }
        point("hedge_soon", count: soon.size, year: soon.flat_map { _1[:exposed] }.filter_map { _1.dig(:sheltered_from, :year) }.min) if soon.any?
      end

      def pond
        ground = Ground.new(@map)
        return nil unless ground.drop_m.to_f >= 1
        ponds = @plan.features.select { Relief::OverflowPoint.applies?(_1) }
        low = ponds.find { |one| one.geometry.centroid.then { |c| (ground.share_at(c.x, c.y) || 1) <= LOW_SHARE } }
        point("pond") if low
      end

      def near_door
        houses = @plan.features.select { _1.kind == "building" }.map(&:id)
        return nil if houses.empty?
        distance = @plan.beds.filter_map do |bed|
          MapFeature.where(id: houses).minimum(MapFeature.sanitize_sql_array([ "ST_Distance(geometry::geography, (SELECT b.geometry::geography FROM map_features b WHERE b.id = ?))", bed.id ]).then { Arel.sql(_1) })
        end.min
        point("near_door", distance: distance.round) if distance && distance <= NEAR_DOOR_M
      end

      def sunny_beds
        return nil if @plan.beds.empty?
        hours = @plan.beds.flat_map { _1.hours.values }.min
        point("sunny_beds", hours: hours.floor) if hours >= Sun::PlantSun::FULL_SUN
      end

      def strata
        count = @sun.growing[:plants].reject { _1[:draft] }.filter_map { _1[:strata] }.uniq.size
        point("strata", count:) if count >= STRATA_FROM
      end

      def measured_soil
        count = @map.soil_samples.count { _1.results.present? }
        point("soil", count:) if count.positive?
      end
  end
end

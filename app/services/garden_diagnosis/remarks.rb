class GardenDiagnosis
  # The remarks of the diagnosis, the most pressing first. The dangers come
  # from Risks::Assessment as they are on its panel; the sun of the beds and
  # of the plants, the soil under each species, the early flowers in a cold
  # hollow and the climate of 2050 are read here.
  class Remarks
    RISK_THEMES = {
      "power_line" => "safety", "tree_fall" => "safety", "fire" => "safety",
      "frost" => "frost", "wind" => "wind", "rain" => "water", "chill" => "climate"
    }.freeze
    # A pond without an overflow is corrected before it is dug.
    NOW_KINDS = %w[power_line tree_fall rain].freeze
    NAMES_SHOWN = 4
    SHADES_SHOWN = 3
    # An acid-loving plant suffers above this pH; a lime-loving one below the other.
    ACID_PLANT_MAX_PH = 6.5
    ALKALINE_PLANT_MIN_PH = 6.0
    EARLY_MONTHS = [ 2, 3 ].freeze
    # The lowest part of the land, where the cold air of the night stays.
    HOLLOW_SHARE = 0.25
    HOLLOW_MIN_DROP_M = 2.0
    SPOT_KEYS = { "today" => "today", 5 => "year_5", 15 => "year_15", 30 => "year_30" }.freeze

    def initialize(map, sun:, plan:, include_networks: false, today: Date.current, climate: :auto, observed: nil)
      @map = map
      @sun = sun
      @plan = plan
      @include_networks = include_networks
      @today = today
      @climate = climate
      @observed = observed
    end

    def all
      @all ||= [ *risks, *dark_beds, *dark_plants, *wrong_soil, *early_flowers, *coming_climate ]
               .sort_by { [ _1.now ? 0 : 1, THEMES.index(_1.theme), _1.severity == "high" ? 0 : 1, _1.key ] }
    end

    private
      def t(key, **) = I18n.t("diagnosis.#{key}", **)

      def num(value) = ActiveSupport::NumberHelper.number_to_rounded(value, precision: 1, separator: ",", strip_insignificant_zeros: true)

      # « Pommier (2), Cassis »: a name once, with its number of plants.
      def names(list)
        counted = list.map { plain(_1) }.tally.map { |name, count| count > 1 ? "#{name} (#{count})" : name }
        counted.first(NAMES_SHOWN).join(", ") + (counted.size > NAMES_SHOWN ? " …" : "")
      end

      # A plant without its number of the plan (« n° 12 — Noyer »): on this
      # page the numbers are those of the remarks.
      def plain(text) = text.gsub(/n° ?\d+ — /, "")

      def remark(key, theme, now:, features:, point:, title:, why:, todo: nil, source: nil, go: nil, severity: nil, action: nil)
        ids = features.uniq
        Remark.new(key:, theme:, now:, severity: severity || (now ? "high" : "watch"), feature_ids: ids, point:, title: plain(title), why: plain(why), todo:,
                   source: source || t("source.#{theme}"), go: go || t("go.#{theme}"), action: action || (ids.any? ? { kind: "open", featureId: ids.first } : nil))
      end

      def plants = @plants ||= @plan.features.select { _1.plant? && _1.geometry.respond_to?(:x) }

      def labels = @labels ||= MapFeature.labels_for(plants)

      def species = @species ||= PlantSpecies.where(id: plants.filter_map(&:plant_species_id).uniq).includes(:common_names).index_by(&:id)

      def species_name(id) = species[id].then { _1.common_name || _1.latin_name }

      def at(feature) = [ feature.geometry.x.round(7), feature.geometry.y.round(7) ]

      # --- The dangers, as the « Risques extrêmes » panel tells them -----

      def risks
        early = early_flower_plants.any?
        Risks::Assessment.new(@map, include_networks: @include_networks, today: @today, climate: @climate, observed: @observed).items.filter_map do |item|
          # The plants standing in the cold hollow say it better than the hollow alone.
          next if early && item.key.start_with?("frost:sector:")
          remark(item.key, RISK_THEMES.fetch(item.kind), now: now?(item), severity: item.severity, features: item.feature_ids, point: item.point,
                 title: item.title, why: item.why, todo: item.todo, source: t("source.#{item.kind}"), go: t("go.#{item.kind}"))
        end
      end

      def now?(item) = item.severity == "high" || (NOW_KINDS.include?(item.kind) && !item.key.start_with?("rain:sector:"))

      # --- Sun -------------------------------------------------------------

      # A bed of the kitchen garden that the design leaves, one day, without
      # the six hours its vegetables ask for: told at the first moment it
      # happens, and the better spot is looked for when the trees are tallest.
      def dark_beds
        last = @sun.moments.last.first
        @plan.beds.filter_map do |bed|
          moment = @sun.moments.map(&:first).find { (bed.hours[SPOT_KEYS[_1]] || 24) < Sun::PlantSun::FULL_SUN } or next
          later, now = bed.hours[SPOT_KEYS[moment]], bed.hours["today"]

          fading = moment != "today" && now && now - later >= 0.5
          why = [ fading ? t("sun.bed.fading", today: num(now), year: moment, later: num(later)) : t("sun.bed.short", hours: num(later)), shade_from(bed.main_shade) ]
          better = BetterSpot.new(@map, sun: @sun, plan: @plan, blocker_id: bed.main_shade&.dig(:id), moment: last).call
          why << t("sun.better", name: better[:name], distance: better[:distance_m], direction: t("directions.#{better[:direction]}"), hours: num(better[:hours][bed.id])) if better
          remark("sun:bed:#{bed.id}", "sun", now: true, features: [ bed.id, bed.main_shade&.dig(:id) ].compact, point: bed.point,
                 title: t("sun.bed.title", name: bed.name), why: why.compact.join(" "), todo: t("sun.bed.todo"),
                 go: shade_go(bed.main_shade), action: better ? move_action(better) : open_action(bed.main_shade&.dig(:id) || bed.id))
        end
      end

      # The plants that will not have the light their sheet asks for, gathered
      # by what shades them: one walnut over five currants is one remark.
      def dark_plants
        dark = @sun.plants(limit: 1000)[:plants].select { _1[:fit] == "too_shady" }
        groups = dark.group_by { shade_id(_1) || "land" }.sort_by { |_, rows| -rows.size }
        # A dense garden has dozens of small shades: the widest apart, the others in one remark.
        groups = [ *groups.first(SHADES_SHOWN), [ "rest", groups.drop(SHADES_SHOWN).flat_map(&:last) ] ] if groups.size > SHADES_SHOWN + 1
        groups.map do |blocker, rows|
          ids = rows.pluck(:id)
          here = plants.select { ids.include?(_1.id) }
          worst = rows.min_by { _1[:hours_per_day].values.last }
          shade = worst[:main_shade] unless blocker == "rest"
          title = rows.one? ? t("sun.plants.title_one", name: labels[worst[:id]] || worst[:name]) : t("sun.plants.title", count: rows.size)
          hours = num(worst[:hours_per_day].values.last)
          lack = rows.one? ? t("sun.plants.why_one", hours:) : t("sun.plants.why", names: names(rows.map { labels[_1[:id]] || _1[:name] }), hours:)
          why = [ lack, shade_from(shade) ]
          remark("sun:shade:#{blocker}", "sun", now: true, features: ids, point: here.first && at(here.first),
                 title:, why: why.compact.join(" "), todo: t("sun.plants.todo"), go: shade_go(shade))
        end
      end

      def shade_id(row) = row.dig(:main_shade, :id)

      def shade_from(shade)
        shade && t("sun.shade_from", name: shade[:name], distance: shade[:distance_m], direction: t("directions.#{shade[:direction]}"))
      end

      def shade_go(shade) = shade ? t("go.sun_shade", name: shade[:name]) : t("go.sun")

      def open_action(id) = { kind: "open", featureId: id }

      def move_action(better)
        { kind: "move", featureId: better[:id], name: better[:name], lng: better[:lng], lat: better[:lat], from: better[:from], lockVersion: better[:lock_version], distanceM: better[:distance_m] }
      end

      # --- Soil ------------------------------------------------------------

      # Species that only live in acid (or in limy) ground, against the
      # nearest pH measured on the land.
      def wrong_soil
        samples = @map.soil_samples.select { _1.location && _1.results.to_h["ph_water"].is_a?(Numeric) }
        return [] if samples.empty?
        plants.group_by(&:plant_species_id).filter_map do |id, list|
          wanted = species[id]&.soil_ph
          next unless wanted == %w[acidic] || wanted == %w[alkaline]
          misplaced = list.filter_map do |plant|
            sample = samples.min_by { metres(at(plant), [ _1.location.x, _1.location.y ]) }
            ph = sample.results["ph_water"]
            [ plant, sample, ph ] if wanted == %w[acidic] ? ph > ACID_PLANT_MAX_PH : ph < ALKALINE_PLANT_MIN_PH
          end
          next if misplaced.empty?
          plant, sample, ph = misplaced.first
          distance = metres(at(plant), [ sample.location.x, sample.location.y ]).round
          source = sample.sampled_on ? t("source.soil_on", label: sample.label, date: I18n.l(sample.sampled_on, format: :long)) : t("source.soil_sample", label: sample.label)
          remark("soil:ph:#{id}", "soil", now: true, features: misplaced.map { _1.first.id }, point: at(plant),
                 title: t("soil.title", name: species_name(id)), why: t("soil.#{wanted.first}", ph: num(ph), distance:, count: misplaced.size),
                 todo: t("soil.todo"), source:)
        end
      end

      def metres(a, b)
        scale = Sun::PlantSun::METERS_PER_DEGREE
        Math.hypot((a[0] - b[0]) * scale * Math.cos(a[1] * Math::PI / 180), (a[1] - b[1]) * scale)
      end

      # --- Frost -----------------------------------------------------------

      # Fruit trees in flower in February or March, where the cold air of the
      # night gathers: the lowest part of the land, or a frost sector.
      def early_flowers
        early_flower_plants.group_by { |plant, _| plant.plant_species_id }.map do |id, list|
          feature, where = list.first
          month = species[id].flowering_months.min
          remark("frost:bloom:#{id}", "frost", now: false, features: list.map { _1.first.id }, point: at(feature),
                 title: t("frost.title", name: species_name(id)), why: t("frost.#{where}", month: I18n.l(Date.new(@today.year, month, 1), format: "%B")),
                 todo: t("frost.todo"), source: t("source.frost_#{where}"))
        end
      end

      def early_flower_plants
        @early_flower_plants ||= begin
          early = plants.select do |plant|
            one = species[plant.plant_species_id]
            one && (one.flowering_months & EARLY_MONTHS).any? && (one.edible_parts & %w[fruit seed]).any?
          end
          early.filter_map do |plant|
            where = if in_frost_sector?(plant) then "sector" elsif in_hollow?(plant) then "hollow" end
            [ plant, where ] if where
          end
        end
      end

      def in_frost_sector?(plant)
        return false unless @map.center
        center = [ @map.center.x, @map.center.y ]
        @frost_sectors ||= @plan.features.select { _1.kind == "sector" && _1.properties.to_h["sector_type"] == "frost" }.filter_map { Sectors::Arc.directions(_1, center) }
        bearing = Sectors::Arc.bearing(center, at(plant))
        @frost_sectors.any? { |from, to| (bearing - from) % 360 <= (to - from) % 360 }
      end

      def in_hollow?(plant)
        @ground ||= Ground.new(@map)
        @ground.drop_m.to_f >= HOLLOW_MIN_DROP_M && (@ground.share_at(*at(plant)) || 1) <= HOLLOW_SHARE
      end

      # --- The climate of 2050 ----------------------------------------------

      def coming_climate
        return [] if @climate == false
        projection = (@climate == :auto ? Providers::Climate.for(@map.region) : @climate)
                     .projection(Providers::Climate::Point.from(@map.center), horizon: "2050", scenario: "moderate")
        return [] unless projection.available?
        suffering = species.values.filter_map do |one|
          check = Climate::PlantCheck.new(Climate::PlantTraits.from(one)).future(projection.data)
          [ one, check[:risks] ] if check[:status] == "at_risk" && PlantsThatLast.include?(one)
        end
        return [] if suffering.empty?
        ids = suffering.map { _1.first.id }
        here = plants.select { ids.include?(_1.plant_species_id) }
        reasons = suffering.flat_map(&:last).uniq.map { t("climate.risks.#{_1}") }
        [ remark("climate:2050", "climate", now: false, features: here.map(&:id), point: here.first && at(here.first),
                 title: t("climate.title", count: suffering.size), why: t("climate.why", names: names(ids.map { species_name(_1) }), reasons: reasons.join(", ")),
                 todo: t("climate.todo")) ]
      rescue Faraday::Error => error
        Rails.logger.info("[diagnosis] projection unavailable: #{error.message}")
        []
      end

      # Trees and shrubs: a strawberry of today will not see 2050.
      module PlantsThatLast
        def self.include?(species) = %w[canopy sub_canopy shrub].include?(species.default_strata)
      end
  end
end

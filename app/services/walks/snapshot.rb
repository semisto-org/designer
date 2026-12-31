module Walks
  # What a client sees of the project on their walk (ClientWalkEdition),
  # built once, when the person looks at it as their client will.
  #
  # An allow-list from end to end: every key below is written here because the
  # page draws with it. Whatever is not named does not leave: no name given to
  # an element, no note, tag, task, reason of an AI, draft, price, photo,
  # other idea, network, address, parcel nor anyone's name. A new property of
  # the map stays private until someone adds it here on purpose.
  class Snapshot
    FORMAT = 1
    # The elements that make the picture. Left out on purpose: the networks
    # and all that is a pipe, a cable or a tank of gas; the notes; the zones
    # and lines of the « Zone » tool; what was read on the land (tests, storms,
    # signs of the season, sectors) and the sign boards, whose words are the team's.
    KINDS = {
      "existing" => %w[building existing_tree existing_hedge wall wet_area path_existing land_cover rock stump],
      "water" => %w[pond basin wetland storage_pit swale ditch spillway river water_tank well spring rain_garden dry_pond soakaway check_dam fascine
                    beaver_dam_analogue hedge_bank diversion half_moon grass_strip fountain lagoon],
      "access" => %w[path track gate parking steps footbridge bike_rack],
      "structures" => %w[greenhouse shelter shed fruit_store compost raised_bed mound graded_terrace graded_profile terrace playground pontoon climber_support
                         fence hedge dead_hedge windbreak compost_toilet light_dwelling tiny_house living_wagon caravan mobile_home solar_panels cold_frame
                         herb_spiral mushroom_logs nursery_bed mulch_area wood_store bench table fire_pit oven gathering_circle hammock swing treehouse den
                         sandpit nest_box insect_hotel wood_pile stone_pile perch],
      "plants" => %w[plant patch],
      "animals" => %w[paddock poultry_house beehive animal_shelter drinking_trough hay_rack]
    }.freeze
    # Sizes, turns and choices among the library's own words: what changes how a thing looks.
    LOOKS = %w[
      height_m eaves_m width_m width_cm length_m depth_m depth diameter_m crown_diameter_m trunk_circumference_cm spacing_m above_ground_m level_m berm
      platform_width_m platform_length_m deck_height_m cut_slope_pct fill_slope_pct slope_ratio grade_pct rotation_deg tilt_deg
      roof ridge roof_flip floors covering material cover surface wood railing hinge shape level_mode permanent rounded rounding health
      fence_type gate_type tank_type pit_origin spillway_lining lagoon_type store_type compost_type table_type bench_type oven_type den_type nest_type
      support_type dwelling_type basin_type seasonality seating liner purpose capacity_l capacity rows bins seats bikes spaces logs hives from_id to_id
    ].freeze
    # How a plant grows and what it looks like (Relief::GrowingPlants).
    GROWTH = %i[strata genus foliage plantType heightM spreadM maturityYears indicative crownForm].freeze
    LOOK = %i[foliageTone leafTexture crownDensity flowerColor fruitColor barkColor autumnColor].freeze
    # Its name comes from the catalogue, never from the person: only with a species.
    CATALOGUE = %i[name latinName].freeze
    STANDS = %i[id lng lat existing training support supportUntil bearing plantedOn plantedLongAgo climbsOnM].freeze
    HEDGE = %i[id kind plantedOn planned plantedLongAgo].freeze
    HEDGE_GROWTH = %i[kind strata heightM widthM maturityYears rows spacingM rowGapM].freeze
    BUILDING = %i[id kind rings height minHeight levels].freeze
    MODEL = %i[id rings roofs height].freeze
    ROAD = %i[id kind points nodes width lanes oneway surface maxspeed bridge tunnel].freeze
    LAND_CLASS = %w[rate storage color kind].freeze
    # One of the library's or the catalogue's words, never a sentence nor a name.
    WORD = /\A[a-z][a-z0-9_-]{0,31}\z/
    # Seven decimals are a centimetre.
    DECIMALS = 7

    # terrain: the geometry of the edition's own rasters (Walks::Rasters).
    def initialize(map, stops:, terrain:, exaggeration: nil)
      @map = map
      @stops = stops
      @terrain = terrain
      @exaggeration = Float(exaggeration, exception: false)&.clamp(1.0, 6.0)
    end

    def build
      {
        "format" => FORMAT, "made_on" => Date.current.iso8601, "terrain" => @terrain, "exaggeration" => @exaggeration,
        "land" => land, "features" => features, "growth" => growth, "stops" => @stops.map { Stop.public(_1) },
        "around" => { "buildings" => buildings, "roads" => roads }
      }
    end

    private
      attr_reader :map

      def land
        point = map.boundary&.centroid || map.center || map.region.center
        {
          "boundary" => rounded(map.geometry_geojson(:boundary)), "location" => point && [ point.x.round(DECIMALS), point.y.round(DECIMALS) ],
          "timezone" => map.region.setting(:relief, :timezone) || Time.zone.tzinfo.name,
          "classes" => (map.region.setting(:relief, :landcover_classes) || {}).to_h { |code, row| [ code.to_s, row.to_h.slice(*LAND_CLASS) ] }
        }
      end

      # The plan as it is kept: what every idea shares and the retained one's own. An AI's drafts wait for a person.
      def shown
        @shown ||= map.features.in_design.active.where(kind: KINDS.values.flatten).order(:id)
                      .select { |feature| KINDS[feature.layer]&.include?(feature.kind) && !feature.removed? && feature.geometry }
      end

      def features
        shown.map do |feature|
          { "type" => "Feature", "geometry" => rounded(feature.geometry_geojson),
            "properties" => { "id" => feature.id, "layer" => feature.layer, "kind" => feature.kind }.merge(looks(feature), situation(feature)) }
        end
      end

      def looks(feature)
        feature.properties.to_h.slice(*LOOKS).select { |_, value| plain?(value) }
      end

      def plain?(value) = value == true || value == false || (value.is_a?(Numeric) && value.to_f.finite?) || (value.is_a?(String) && (value.match?(WORD) || value.match?(/\A-?\d+(\.\d+)?\z/)))

      # What tells the land today from the project (map/scenario.ts).
      def situation(feature)
        return (feature.planted? ? { "planted_on" => feature.planted_on.iso8601 } : {}) if feature.plant?
        return { "planned" => true } if feature.planned?
        feature.to_remove? ? { "to_remove" => true } : {}
      end

      def growth
        data = Relief::GrowingPlants.new(map).as_json
        ids = shown.to_set(&:id)
        kept = ->(rows) { rows.select { ids.include?(_1[:id]) } }
        {
          "today" => data[:today], "origin" => data[:origin],
          "plants" => kept.(data[:plants]).map { |row| plant(row) },
          "patches" => kept.(data[:patches]).map { |row| { "id" => row[:id], "ring" => rounded(row[:ring]), "lines" => row[:lines].map { |line| grows(line).merge(count(line)) } } },
          "hedges" => kept.(data[:hedges]).map { |row| hedge(row) }
        }
      end

      def plant(row)
        grows(row).merge(said(row, STANDS)).merge(
          { "graft" => row[:graft] && { "form" => word(row[:graft][:form]), "trunkHeight" => row[:graft][:trunkHeight], "vigor" => word(row[:graft][:vigor]) },
            "kept" => row[:kept] && said(row[:kept], %i[height width]), "measures" => row[:measures] && said(row[:measures], %i[height crown girth on]) }.compact
        )
      end

      def hedge(row)
        said(row, HEDGE).merge("line" => rounded(row[:line]), "growth" => said(row[:growth] || {}, HEDGE_GROWTH), "looks" => row[:looks].map { |look| grows(look) })
      end

      def grows(row)
        said(row, GROWTH).merge(row[:speciesId] ? said(row, CATALOGUE) : {})
                         .merge("flowering" => months(row[:flowering]), "fruiting" => months(row[:fruiting]), "look" => said(row[:look] || {}, LOOK))
      end

      def count(line) = said(line, %i[quantity shown])
      def months(list) = Array(list).select { |month| (1..12).cover?(month) }
      def word(value) = (value if value.is_a?(String) && value.match?(WORD))
      # Only the keys that say something: the page puts back what is missing (relief/walk/edition.ts).
      def said(row, keys) = row.to_h.symbolize_keys.slice(*keys).compact.reject { |_, value| value == false }.transform_keys(&:to_s)

      # The houses around, their volumes only: OpenStreetMap's, or the region's 3D model.
      def buildings
        answer = Relief::BuildingsAround.available?(map) ? Relief::BuildingsAround.new(map).call : nil
        return nil unless answer
        models = answer[:models]
        { "available" => true, "attribution" => answer[:attribution], "buildings" => rows(answer[:buildings], BUILDING),
          "models" => models && { "attribution" => models[:attribution], "buildings" => rows(models[:buildings], MODEL) } }.compact
      end

      # The roads, without their names: a street's name is an address.
      def roads
        answer = Relief::RoadsAround.available? ? Relief::RoadsAround.new(map).call : nil
        return nil unless answer
        { "available" => true, "attribution" => Array(answer[:attribution]), "roads" => rows(answer[:roads], ROAD), "edges" => answer[:edges] }
      end

      def rows(list, keys) = Array(list).map { |row| row.to_h.symbolize_keys.slice(*keys).stringify_keys }

      def rounded(value)
        case value
        when Hash then value.to_h.slice("type", "coordinates").transform_values { rounded(_1) }
        when Array then value.map { rounded(_1) }
        when Float then value.round(DECIMALS)
        else value
        end
      end
  end
end

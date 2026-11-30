class PlantFit
  # What a map tells about its growing conditions, read from what the app
  # already holds: the climate zone, the exposures of its planting patches,
  # its soil analyses and the constraints written in its project sheet. Each
  # signal remembers where it comes from, so the person can see why.
  #
  # Known facts rule a species out (`excluded_by`): less hardy than the
  # zone, invasive in the country, toxic for the animals of the project or
  # for what its sheet asks to keep away (children, pets).
  # Everything else becomes a criterion of PlantFit, judged or unknown.
  class Site
    # Project sheet livestock → PlantVocabulary toxic_for keys.
    LIVESTOCK_TOXICITY = {
      "chickens" => "poultry", "ducks_geese" => "poultry", "sheep" => "sheep", "goats" => "sheep",
      "donkeys_horses" => "horses", "cattle" => "cattle"
    }.freeze
    SHEET_SOIL_TYPES = { "clay" => "clay", "sandy" => "sandy", "stony" => "stony", "calcareous" => "chalky" }.freeze
    # Texture class of a soil analysis (SoilAnalysis::TextureClass) → soil type.
    TEXTURE_SOIL_TYPES = {
      "sand" => "sandy", "loamy_sand" => "sandy", "sandy_loam" => "sandy",
      "loam" => "loam", "silt_loam" => "loam", "silt" => "loam",
      "sandy_clay_loam" => "clay", "clay_loam" => "clay", "silty_clay_loam" => "clay",
      "sandy_clay" => "clay", "silty_clay" => "clay", "clay" => "clay"
    }.freeze
    ACID_BELOW = 6.0
    ALKALINE_ABOVE = 7.5
    PH_ORDER = %w[acidic neutral alkaline].freeze

    Signal = Data.define(:values, :origin) do
      def as_json(*) = { values:, origin: }
    end

    attr_reader :map

    def initialize(map)
      @map = map
    end

    def zone = map.hardiness_zone
    def country = map.country_code

    def signals
      @signals ||= {
        "hardiness" => (Signal.new(values: [ zone ], origin: "climate") if zone),
        "exposure" => exposure_signal,
        "moisture" => moisture_signal,
        "soil_type" => soil_type_signal,
        "ph" => ph_signal
      }.compact
    end

    # Project sheet who.keep_away → PlantVocabulary toxic_for keys.
    KEEP_AWAY_TOXICITY = { "toxic_humans" => "humans", "toxic_dogs" => "dogs", "toxic_cats" => "cats" }.freeze

    # Toxicity keys of the animals the project keeps and of what its sheet
    # asks to keep away (people, pets).
    def toxic_for
      @toxic_for ||= begin
        animals = Array(sheet_section("livestock")["species"]).filter_map { |s| LIVESTOCK_TOXICITY[s] }
        (animals + keep_away.filter_map { |k| KEEP_AWAY_TOXICITY[k] }).uniq
      end
    end

    # What the project sheet asks the palette to keep away (who.keep_away).
    def keep_away = @keep_away ||= Array(sheet_section("who")["keep_away"])

    # Fewer melliferous plants near where people live: no « melliferous »
    # need among the suggestions.
    def avoid_stings? = keep_away.include?("stings")

    # Why a known fact rules the species out, or nil.
    def excluded_by(species)
      return "hardiness" if zone && species.hardiness_zone && species.hardiness_zone > zone
      return "invasive" if species.invasive_in?(country)
      return "toxic" if (species.toxic_for & toxic_for).any?
      nil
    end

    def fit(species) = PlantFit.new(species, signals.map { |key, signal| criterion(key, signal, species) })

    # What the wild plants noted in « Sol » say about this soil
    # (SoilAnalysis::BioindicatorCatalog): [{ key:, plants:, unverified: }],
    # strongest first, for the indications the palette can act on. A rare
    # plant alone is not enough to speak.
    SOIL_HINTS = %w[compaction nitrogen_poor waterlogging dry acidic calcareous].freeze
    POOR_SOIL = %w[compaction nitrogen_poor].freeze
    HINT_MIN_SCORE = 2

    def soil_hints
      @soil_hints ||= SoilAnalysis::BioindicatorCatalog.tally(bioindicators)
        .select { |row| SOIL_HINTS.include?(row[:key]) && row[:score] >= HINT_MIN_SCORE }
        .map { |row| row.slice(:key, :plants, :unverified) }
    end

    # A compacted or poor soil, by its wild plants: the plants that say so, or nil.
    # It asks for more nitrogen fixers and pioneers (design guide `palette`).
    def poor_soil_plants
      plants = soil_hints.select { POOR_SOIL.include?(_1[:key]) }.flat_map { _1[:plants] }.uniq
      plants.presence
    end

    def as_json(*) = { signals: signals.transform_values(&:as_json), soilHints: soil_hints, toxicFor: toxic_for, keepAway: keep_away, country: }

    private
      def criterion(key, signal, species)
        field, status = case key
        when "hardiness" then [ "hardiness_zone", hardiness(species) ]
        when "exposure" then [ "exposures", among(species.exposures, signal.values) ]
        when "moisture" then [ "soil_moisture", moisture(species.soil_moisture, signal.values) ]
        when "soil_type" then [ "soil_types", soil_type(species.soil_types, signal.values) ]
        when "ph" then [ "soil_ph", ph(species.soil_ph, signal.values) ]
        end
        Criterion.new(key:, status:, field:, site: signal.values, verified: species.provenance_status(field) == "sourced")
      end

      def hardiness(species)
        return "unknown" unless species.hardiness_zone
        species.hardiness_zone <= zone ? "fits" : "misfit"
      end

      def among(known, site) = known.empty? ? "unknown" : ((known & site).any? ? "fits" : "misfit")

      # The site may be wet in one corner and dry in another: the best match
      # over what it offers.
      def moisture(known, site)
        return "unknown" if known.empty?
        best(site.map do |value|
          wanted = value == "wet" ? %w[wet waterlogged] : %w[dry]
          (known & wanted).any? ? "fits" : (known.include?("moist") ? "partial" : "misfit")
        end)
      end

      # Soil type lists rarely name every soil a plant tolerates: a soil not
      # listed is a doubt, not a refusal.
      def soil_type(known, site) = known.empty? ? "unknown" : ((known & site).any? ? "fits" : "partial")

      def ph(known, site)
        return "unknown" if known.empty?
        best(site.map do |value|
          next "fits" if known.include?(value)
          distance = known.map { |k| (PH_ORDER.index(k).to_i - PH_ORDER.index(value).to_i).abs }.min
          distance == 1 ? "partial" : "misfit"
        end)
      end

      def best(statuses) = statuses.min_by { |s| %w[fits partial misfit].index(s) }

      def sheet_section(name) = map.project_sheet.section(name)
      def sheet_soil = Array(sheet_section("constraints")["soil"])

      def exposure_signal
        values = map.features.active.where(kind: PlantableFeature::PATCH).filter_map { |f| f.properties["exposure"].presence }.uniq
        values = PlantVocabulary.keys(:exposures) & values
        Signal.new(values:, origin: "patches") if values.any?
      end

      def moisture_signal
        values = sheet_soil.filter_map { |s| { "wet" => "wet", "dry" => "dry" }[s] }
        values << "wet" if Array(sheet_section("constraints")["water"]).include?("flooding")
        return Signal.new(values: values.uniq, origin: "sheet") if values.any?
        values = hinted("waterlogging" => "wet", "dry" => "dry")
        Signal.new(values:, origin: "bioindicators") if values.any?
      end

      def soil_type_signal
        textures = analysed_samples.filter_map do |sample|
          r = sample.results
          SoilAnalysis::TextureClass.classify(sand: r["sand_pct"], silt: r["silt_pct"], clay: r["clay_pct"])
        end.filter_map { |texture| TEXTURE_SOIL_TYPES[texture] }.uniq
        return Signal.new(values: textures, origin: "soil_samples") if textures.any?
        values = sheet_soil.filter_map { |s| SHEET_SOIL_TYPES[s] }.uniq
        Signal.new(values:, origin: "sheet") if values.any?
      end

      def ph_signal
        readings = analysed_samples.filter_map { |sample| sample.results["ph_water"]&.to_f }
        if readings.any?
          median = readings.sort[readings.size / 2]
          value = median < ACID_BELOW ? "acidic" : (median > ALKALINE_ABOVE ? "alkaline" : "neutral")
          return Signal.new(values: [ value ], origin: "soil_samples")
        end
        values = sheet_soil.filter_map { |s| { "acidic" => "acidic", "calcareous" => "alkaline" }[s] }.uniq
        return Signal.new(values:, origin: "sheet") if values.any?
        values = hinted("acidic" => "acidic", "calcareous" => "alkaline")
        Signal.new(values:, origin: "bioindicators") if values.any?
      end

      # Site values the wild plants point to, by indication.
      def hinted(mapping) = soil_hints.filter_map { |row| mapping[row[:key]] }.uniq

      def bioindicators = @bioindicators ||= map.bioindicator_observations.active.to_a

      def analysed_samples = @analysed_samples ||= map.soil_samples.select { |s| s.results.present? }
  end
end

module Deliverable
  # The plants of a client deliverable's plan, for its « Palette végétale »
  # and « Calendrier de récolte » pages and the sheet a numbered plant opens
  # (Michael, 2026-12-01). Built from the publication's snapshot (the plants
  # the plan shows, frozen at publication), with what the catalogue knows of
  # each species and variety read live: the catalogue is public knowledge,
  # nothing in it comes from the team.
  #
  # Groups: « Existant » (the trees already on the land and the plants
  # already in the ground at publication), then the project, one group per
  # variant shown (the common part in each, so that each group is that
  # variant's whole palette), or one « Projet » when a single one is shown.
  # When the team hides the species of the plants to come, the project is
  # left out: the client sees only what already grows.
  class Plants
    EXISTING = "existing".freeze
    # Tallest first, as the palette reads.
    STRATA_ORDER = PlantVocabulary::STRATA

    def initialize(publication)
      @publication = publication
      @snapshot = publication.snapshot || {}
      @growth = @snapshot["growth"] || {}
    end

    def as_json(*)
      return nil if plants.empty? && patches.empty?
      { groups:, species: species_json, varieties: varieties_json, speciesToCome: species_to_come? }
    end

    private
      # The plan has plants to come whose species the team keeps for the
      # detailed design: the palette says so instead of listing them.
      def species_to_come?
        @snapshot["planned_species_hidden"] == true && (patches.any? || plants.any? { |plant| !existing?(plant) })
      end

      def plants = Array(@growth["plants"])
      def patches = Array(@growth["patches"])

      # The day the snapshot was taken: a plant planted before is in the ground.
      def taken_on
        @taken_on ||= (Date.iso8601(@snapshot["taken_at"].to_s[0, 10]) rescue Date.current)
      end

      def features_by_id
        @features_by_id ||= Array(@snapshot["features"]).index_by { |f| f.dig("properties", "id") }
      end

      def variant_of(id) = features_by_id.dig(id, "properties", "variant_id")

      # The name the team gave this plant on the plan (« 5 Cerisier Tardif
      # de Schneider »), without the number it repeats: often its variety,
      # which the plan shows and its species alone does not (Lautenne,
      # 2026-12-14). Nil when it is only the species' name again, or hidden.
      def own_name(id, number = features_by_id.dig(id, "properties", "number"))
        name = features_by_id.dig(id, "properties", "name").to_s.strip
        name = name.sub(/\A#{Regexp.escape(number.to_s)}(?:\s*[-–—·.:]\s*|\s+)/, "") if number.present?
        name.presence
      end

      def existing?(plant)
        return true if plant["existing"] || plant["plantedLongAgo"]
        planted = plant["plantedOn"].presence && (Date.iso8601(plant["plantedOn"]) rescue nil)
        planted.present? && planted <= taken_on
      end

      # [{ key:, variantId:, name:, rows: [...] }], empty groups left out.
      def groups
        existing = []
        project = []
        plants.each do |plant|
          entry = { plant:, quantity: 1, number: plant["number"], variant: variant_of(plant["id"]) }
          (existing?(plant) ? existing : project) << entry
        end
        patches.each do |patch|
          variant = variant_of(patch["id"])
          Array(patch["lines"]).each { |line| project << { plant: line, quantity: line["quantity"].to_i, number: nil, variant: } }
        end

        # The species of the plants to come are kept for the detailed
        # design (`hide_planned_species`): only what is already there.
        project = [] if @snapshot["planned_species_hidden"]

        result = []
        result << { key: EXISTING, variantId: nil, name: nil, rows: rows(existing) } if existing.any?
        named = Array(@snapshot["variants"])
        if named.size > 1
          named.each do |variant|
            entries = project.select { |e| e[:variant].nil? || e[:variant] == variant["id"] }
            result << { key: "variant-#{variant['id']}", variantId: variant["id"], name: variant["name"], rows: rows(entries) } if entries.any?
          end
        elsif project.any?
          result << { key: "project", variantId: nil, name: nil, rows: rows(project) }
        end
        result
      end

      # One row per species and variety (or per name for a tree the catalogue
      # does not know), with how many and which numbers.
      def rows(entries)
        entries.group_by { |e| row_key(e[:plant]) }.map do |key, list|
          plant = list.first[:plant]
          numbers = list.filter_map { |e| e[:number].presence&.to_s }.uniq.sort_by { |n| [ n.to_i, n ] }
          {
            # The plants of this line the team named otherwise (their variety, mostly).
            ownNames: own_names(list, plant["name"]),
            key:, speciesId: plant["speciesId"], varietyId: plant["varietyId"],
            name: plant["name"], latinName: plant["latinName"], strata: plant["strata"],
            count: list.sum { |e| e[:quantity] }, numbers:,
            harvestMonths: harvest_months(plant), floweringMonths: Array(plant["flowering"]),
            pruningMonths: Array(species_records[plant["speciesId"]]&.pruning_months),
            productionStartYear: production_start(plant)
          }
        end.sort_by { |row| [ STRATA_ORDER.index(row[:strata]) || STRATA_ORDER.size, row[:name].to_s.downcase ] }
      end

      # [{ number:, name: }] for the plants of a line whose own name says
      # more than the line's name, by number.
      def own_names(list, row_name)
        list.filter_map do |entry|
          id = entry[:plant]["id"] or next
          name = own_name(id, entry[:number])
          next if name.nil? || PlantSpecies.normalize_name(name) == PlantSpecies.normalize_name(row_name.to_s)
          { number: entry[:number].presence&.to_s, name: }
        end.uniq.sort_by { |n| [ n[:number].to_i, n[:number].to_s, n[:name] ] }
      end

      def row_key(plant)
        plant["speciesId"] ? "#{plant['speciesId']}-#{plant['varietyId']}" : "unknown-#{plant['strata']}"
      end

      # When it is picked: the variety's own picking month, else the species'.
      def harvest_months(plant)
        picking = variety_records[plant["varietyId"]]&.picking_month
        return [ picking ] if picking.to_i.between?(1, 12)
        species = species_records[plant["speciesId"]]
        return [] if species && !species.edible?
        Array(species&.harvest_months.presence || species&.fruiting_months.presence || plant["fruiting"])
      end

      # How many years after planting it starts to give (PlantGrowth's cascade).
      def production_start(plant)
        species = species_records[plant["speciesId"]]
        return nil unless species
        PlantGrowth.production_start(strata: plant["strata"], species:, variety: variety_records[plant["varietyId"]]).years
      end

      def all_lines = plants + patches.flat_map { |p| Array(p["lines"]) }

      def species_records
        @species_records ||= PlantSpecies.where(id: all_lines.filter_map { _1["speciesId"] }.uniq).with_photos.index_by(&:id)
      end

      def variety_records
        @variety_records ||= PlantVariety.where(id: all_lines.filter_map { _1["varietyId"] }.uniq).index_by(&:id)
      end

      # What the plant's sheet tells of each species (never its provenance
      # bookkeeping): keyed by id, for the page to look up.
      def species_json
        species_records.values.to_h do |species|
          [ species.id.to_s, species.summary_json.merge(
            floweringMonths: species.flowering_months, fruitingMonths: species.fruiting_months, pruningMonths: species.pruning_months,
            growthRate: species.growth_rate, lifeCycle: species.life_cycle, wateringNeed: species.watering_need,
            maturityYears: species.maturity_years, productionStartYear: species.production_start_year,
            photo: species.photo_json
          ) ]
        end
      end

      def varieties_json
        variety_records.values.to_h do |variety|
          [ variety.id.to_s, variety.summary_json.merge(
            tasteRating: variety.taste_rating, productivity: variety.productivity, ripening: variety.ripening,
            diseaseResistance: variety.disease_resistance, uses: variety.uses,
            pickingMonth: variety.picking_month, eatingFromMonth: variety.eating_from_month, eatingUntilMonth: variety.eating_until_month
          ) ]
        end
      end
  end
end

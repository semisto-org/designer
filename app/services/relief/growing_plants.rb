module Relief
  # The map's plants as the 3D view grows them year after year: each plant
  # point and each patch line with its adult height and spread, the years it
  # takes to get there and when it went (or goes) into the ground. Sizes and
  # maturity follow PlantGrowth's cascade (variety, species, growth rate,
  # strata default) and say when they are only indicative. The growth curve
  # itself is drawn in the browser (relief/growth.ts).
  class GrowingPlants
    # A patch holds at most this many plants in 3D (a dense ground cover
    # would otherwise weigh more than the rest of the garden).
    PATCH_LIMIT = 600
    # Every kind that grows in the 3D view.
    GROWING_KINDS = [ PlantableFeature::PLANT, "patch", PlantPalette::EXISTING_KIND, *HedgeGrowth::KINDS ].freeze

    # `drafts`: also the plants an AI proposed and nobody reviewed yet
    # (`draft: true`, with their rationale), shown as ghosts in the editor's
    # 3D view; never in a public one.
    # `variant`: grow that variant's project (a publication's chosen one)
    # instead of the retained one (MapFeature.in_design).
    def initialize(map, drafts: false, variant: nil)
      @map = map
      @drafts = drafts
      @scope = variant ? map.features.where(variant_id: [ nil, variant.id ]) : map.features.in_design
      @quantities = map.planted_quantities(variant:)
    end

    # Every variant's plants at once (`variants`, the retained one first): the
    # 3D view goes from one variant to another without asking again. One pass
    # per variant, because a patch counts with its variant's plants; a
    # variant that grows nothing of its own adds nothing.
    def self.across(map, variants, drafts: false)
      first, *others = variants
      own = others.any? ? map.features.where(variant_id: others.map(&:id), kind: GROWING_KINDS).distinct.pluck(:variant_id) : []
      passes = [ first, *others.select { own.include?(_1.id) } ].map { |variant| new(map, drafts:, variant:).as_json }
      return passes.first if passes.one?

      all = ->(key) { passes.flat_map { |pass| pass[key] }.uniq { |row| row[:id] } }
      { today: passes.first[:today], origin: passes.pluck(:origin).min, plants: all.(:plants), patches: all.(:patches), hedges: all.(:hedges) }
    end

    # A plant row's size at `target` (a Date), as the 3D view grows it: a
    # planned plant goes into the ground today; nil before its planting or
    # once a support plant gave way. { height:, spread: } in metres.
    def self.size_at(plant, target:, today: Date.current)
      planted_on = plant[:plantedOn] && (Date.iso8601(plant[:plantedOn]) rescue nil)
      age = plant[:plantedLongAgo] ? PlantGrowth::Curve::MEASURED_LONG_AGO : (target - (planted_on || today)) / 365.25
      form = PlantGrowth::Curve.form(plant[:strata], plant[:plantType])
      training = PlantGrowth::Curve.training(form, plant[:training])
      graft = training == "free" ? PlantGrowth::Curve.graft(form, plant[:graft]) : nil
      support_until = plant[:support] && !plant[:plantedLongAgo] ? plant[:supportUntil] : nil
      PlantGrowth::Curve.size_at(
        strata: plant[:strata], height: plant[:heightM], spread: plant[:spreadM], maturity: plant[:maturityYears],
        age: age.to_f, training:, graft:, until_years: support_until,
        measured: PlantGrowth::Curve.measured(plant[:measures], planted_on:), kept: plant[:kept]
      )
    end

    def as_json(*)
      plants = plant_rows + existing_tree_rows
      climbing_heights(plants)
      patches = patch_rows
      dates = plants.filter_map { |p| p[:plantedOn] }
      {
        today: Date.current.iso8601,
        # Year 0: the first planting, or today when nothing is planted yet.
        origin: [ dates.min, Date.current.iso8601 ].compact.min,
        plants:, patches:, hedges: hedge_rows
      }
    end

    # A hedge row's size at `target` (a Date), as the 3D view grows it:
    # { height:, width: } in metres, nil before its planting.
    def self.hedge_size_at(hedge, target:, today: Date.current)
      age = if hedge[:plantedLongAgo] then :adult
      else (target - (hedge[:plantedOn] ? Date.iso8601(hedge[:plantedOn]) : today)).to_f / 365.25
      end
      HedgeGrowth.size_at(hedge[:growth], age:)
    end

    private
      # A climber goes up what it climbs on (ClimbingSupport): `climbsOnM`,
      # the height the 3D view draws it to, or nil (a post of its own).
      def climbing_heights(plants)
        climbers = plants.select { |p| p[:climbsOn] && p[:strata] == ClimbingSupport::STRATA }
        plants.each { |p| p.delete(:climbsOn) unless climbers.include?(p) }
        return if climbers.empty?
        rows = plants.index_by { |p| p[:id] }
        supports = @map.features.where(id: climbers.map { |p| p[:climbsOn] }).index_by(&:id)
        climbers.each do |plant|
          support = supports[plant.delete(:climbsOn)]
          next unless ClimbingSupport.usable?(support)
          plant[:climbsOnM] = ClimbingSupport.height_of(support, tree_height: rows[support.id]&.dig(:heightM)).round(2)
        end
      end

      def plant_rows
        statuses = @drafts ? %w[active draft] : %w[active]
        @scope.where(kind: PlantableFeature::PLANT, status: statuses).order(:id).filter_map do |feature|
          point = feature.geometry
          next unless point.respond_to?(:x)

          key = [ feature.plant_species_id, feature.plant_variety_id ]
          growth(key).merge(
            id: feature.id, lng: point.x.round(7), lat: point.y.round(7),
            number: feature.properties["number"].presence,
            ownName: feature.name.presence,
            training: feature.plant_training,
            # A support plant gives way to the productive ones: removed
            # `supportUntil` years after it was planted, when that is set.
            support: feature.support_plant?(@quantities.palette_role_for(key)),
            supportUntil: feature.support_until,
            graft: feature.plant_graft,
            # The height and width pruning holds it to, and the direction of an espalier's wires.
            kept: feature.plant_kept, bearing: feature.espalier_bearing,
            # What someone measured on the tree itself (height, crown, girth, day).
            measures: feature.plant_measures,
            plantedOn: (feature.known_planted_on&.iso8601 rescue nil),
            # In the ground since an unknown date: grown already.
            plantedLongAgo: feature.planted_on_precision == "unknown",
            # What it climbs on (« Grimpe sur »), for a climber: climbing_heights reads it.
            climbsOn: ClimbingSupport.support_id(feature)
          ).merge(feature.status == "draft" ? { draft: true, rationale: feature.rationale.presence } : {})
        end
      end

      # The trees already on the land (« Arbre existant »), alive and not
      # taken away: drawn at the size noted on them (height, crown), grown
      # already. Their species is the one they are linked to, else the
      # catalogue's for the species or the name typed on them. A tree the
      # catalogue does not know (« Pin d'Autriche ») still looks like itself:
      # TreeName reads its genus, and its crown says how tall a tree to draw.
      def existing_tree_rows
        trees = @scope.where(kind: PlantPalette::EXISTING_KIND, status: "active").order(:id).to_a
                    .reject { |f| f.removed? || f.properties["health"] == "dead" || !f.geometry.respond_to?(:x) }
        ids = PlantSpecies.ids_for_names(trees.flat_map { |f| [ f.properties["species"].to_s, f.name.to_s ] })
        linked = PlantSpecies.where(id: trees.filter_map(&:tree_species_id)).pluck(:id).to_set
        trees.map do |feature|
          props = feature.properties
          species_id = feature.tree_species_id if linked.include?(feature.tree_species_id)
          species_id ||= ids[PlantSpecies.normalize_name(props["species"])]
          # Its name counts only when its species was left empty or says nothing.
          species_id ||= ids[PlantSpecies.normalize_name(feature.name)] unless TreeName.latin(props["species"])
          height = positive(props["height_m"])
          crown = positive(props["crown_diameter_m"])
          girth = positive(props["trunk_circumference_cm"])&.round
          strata = species_id ? nil : existing_strata(height, crown)
          growth([ species_id, nil ], strata:).merge(species_id ? {} : unlisted_looks(props["species"], feature.name)).merge(
            id: feature.id, lng: feature.geometry.x.round(7), lat: feature.geometry.y.round(7),
            number: props["number"].presence, ownName: feature.name.presence, existing: true,
            training: nil, support: false, supportUntil: nil, graft: nil,
            measures: (height || crown || girth) ? { height:, crown:, girth:, on: nil } : nil,
            plantedOn: nil, plantedLongAgo: true
          )
        end
      end

      # What the 3D draws a tree out of the catalogue with, from the species or
      # the name typed on it: its genus, silhouette, foliage and colours. Its
      # latin name only when someone typed one: a guess is never shown.
      def unlisted_looks(species, name)
        latin = TreeName.latin(species) || TreeName.latin(name)
        return {} unless latin

        {
          latinName: TreeName.latin_as_typed(species), genus: latin.split.first.downcase,
          foliage: PlantFoliage.guess(latin), crownForm: PlantCrownForm.guess(latin)&.fetch(:form),
          look: PlantLook.guess(latin).transform_keys { |trait| trait.to_s.camelize(:lower).to_sym }
        }
      end

      # The hedges, windbreaks and hedge banks of the design, and the hedges
      # already on the land: each a line of plants that grows (HedgeGrowth),
      # from its planting (built_on), or from today when it is still to plant;
      # one already there with no date is grown. Its plants wear the looks
      # of its own species in turn, else of the palette's hedge species.
      def hedge_rows
        statuses = @drafts ? %w[active draft] : %w[active]
        looks = hedge_looks
        @scope.where(kind: HedgeGrowth::KINDS, status: statuses).includes(:patch_items).order(:id).filter_map do |feature|
          props = feature.properties.to_h
          next if feature.removed?

          line = line_of(feature.geometry_geojson)
          next if line.size < 2

          growth = HedgeGrowth.for(feature.kind, props)
          built = props["built_on"].is_a?(String) ? (Date.iso8601(props["built_on"][0, 10]).iso8601 rescue nil) : nil
          planned = props["planned"] == true
          {
            id: feature.id, kind: feature.kind, name: feature.name.presence,
            label: feature.name.presence || I18n.t("editor.kinds.#{feature.kind}"),
            line:, growth:,
            plantedOn: (built unless planned), planned:,
            plantedLongAgo: !planned && built.nil?,
            looks: feature.kind == "existing_hedge" ? [] : feature.patch_items.map { hedge_look(_1.key) }.presence || looks
          }.merge(feature.status == "draft" ? { draft: true, rationale: feature.rationale.presence } : {})
        end
      end

      # The palette's hedge species (role « hedge »), as the 3D view dresses
      # a hedge's plants: their names, leaves, flowers and fruits.
      def hedge_looks
        keys = @quantities.palette.reject(&:draft?).select { _1.role == "hedge" }.map(&:key).first(8)
        keys.map { hedge_look(_1) }
      end

      def hedge_look(key) = growth(key).slice(:speciesId, :varietyId, :name, :latinName, :foliage, :plantType, :flowering, :fruiting, :look, :crownForm)

      def line_of(geojson)
        coords = geojson.to_h["coordinates"]
        coords = coords.first if geojson.to_h["type"] == "MultiLineString"
        Array(coords).filter_map { |lng, lat| [ lng.to_f.round(7), lat.to_f.round(7) ] if lng && lat }
      end

      def positive(value)
        number = Float(value, exception: false)
        number if number&.positive?
      end

      # A tree the catalogue does not know: its strata from its size.
      def existing_strata(height, crown)
        size = [ height.to_f, crown.to_f ].max
        size >= 10 ? "canopy" : size >= 4 ? "sub_canopy" : "shrub"
      end

      def patch_rows
        @quantities.patches.filter_map do |patch|
          ring = patch.feature.geometry_geojson&.dig("coordinates", 0)
          next unless ring && patch.lines.any?

          total = patch.lines.sum(&:quantity)
          scale = total > PATCH_LIMIT ? PATCH_LIMIT.to_f / total : 1.0
          lines = patch.lines.map do |line|
            growth(line.item.key, strata: line.strata).merge(quantity: line.quantity, shown: (line.quantity * scale).round)
          end
          { id: patch.feature.id, name: patch.feature.name.presence, ring:, lines: }
        end
      end

      # Growth inputs of a species/cultivar on this map (its strata may be
      # the palette's), cached per key.
      def growth(key, strata: nil)
        @growth ||= {}
        @growth[[ key, strata ]] ||= begin
          species = @quantities.species_index[key.first] || (key.first && PlantSpecies.find_by(id: key.first))
          variety = key.last && (@quantities.variety_index[key.last] || PlantVariety.find_by(id: key.last))
          strata ||= (species && (@quantities.strata_for(key) || species.default_strata)) || "shrub"
          {
            speciesId: species&.id, varietyId: variety&.id, strata:,
            name: [ species&.common_name || species&.latin_name, variety && "'#{variety.name}'" ].compact.join(" ").presence,
            latinName: variety&.full_latin_name || species&.latin_name,
            foliage: species&.foliage_type.presence || PlantFoliage.guess(species&.latin_name), plantType: species&.plant_type,
            # Its months in flower and in fruit, for the seasons of the 3D view.
            flowering: species&.flowering_months.presence || [],
            fruiting: species&.fruiting_months.presence || species&.harvest_months.presence || [],
            # What it needs, to say in 3D whether a spot suits it (relief/plantFit.ts).
            exposures: species&.exposures.presence || [],
            soilMoisture: species&.soil_moisture.presence || [],
            hardinessZone: species&.hardiness_zone,
            # Its colours and proportions (PlantLook): foliage tone, leaf
            # texture, crown density, flower, fruit, bark and autumn colours.
            look: PlantLook.values(species),
            **PlantGrowth.inputs(strata:, species:, variety:)
          }
        end
      end
  end
end

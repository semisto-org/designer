module Collab
  # Builds the frozen copy of a map that a public view serves: the terrain
  # outline, the chosen layers' features and the keys of the region layers.
  # This is the privacy boundary of the public view: everything that must not
  # leave (networks, address, parcels, notes, drafts, planned or removed
  # elements, who made what) is dropped HERE, at publication time, and never reaches the
  # snapshot.
  class PublicSnapshot
    FORMAT = 1
    # The dimensions the public 3D view digs water works with (ponds,
    # swales, dams…): sizes only, nothing about who or why.
    EARTHWORK_KINDS = %w[pond swale keyline ditch check_dam beaver_dam_analogue fascine hedge_bank half_moon grass_strip].freeze
    EARTHWORK_PROPERTIES = %w[depth_m depth width_m width berm height_m material spacing_m diameter_m use cover].freeze
    # Paths and tracks keep their width: the plan draws them as a band of their true width.
    PATH_KINDS = %w[path track].freeze
    PATH_PROPERTIES = %w[width_m surface].freeze
    # What the published 3D stands: fences by type and height, the pontoons
    # (the plan draws them at their size too) and the silhouettes set down for scale.
    KIND_PROPERTIES = {
      "fence" => %w[fence_type height_m], "paddock" => %w[fence_type height_m], "dead_hedge" => %w[height_m width_m], "scale_figure" => %w[figure],
      "pontoon" => %w[width_m platform_width_m platform_length_m deck_height_m wood railing]
    }.freeze
    # The elements relief/fixtures.ts stands in 3D: only what changes how they
    # look, never the rest of the card (what a well holds, how many hives).
    LOOK_PROPERTIES = {
      "water_tank" => %w[tank_type capacity_l depth_m above_ground_m rotation_deg], "storage_pit" => %w[pit_origin capacity_l depth_m],
      "pump" => %w[pump_power], "gutter" => %w[material width_cm], "spillway" => %w[width_m spillway_lining], "soakaway" => %w[diameter_m],
      "river" => %w[width_m permanent], "path_existing" => %w[width_m surface], "parking" => %w[spaces surface], "gate" => %w[width_m gate_type rotation_deg],
      "land_cover" => %w[cover], "grass_strip" => %w[cover], "lagoon" => %w[lagoon_type], "fruit_store" => %w[store_type],
      "compost" => %w[compost_type bins rotation_deg], "poultry_house" => %w[species capacity rotation_deg], "beehive" => %w[rotation_deg],
      "gas_tank" => %w[tank_type capacity_l rotation_deg], "infiltration_test" => %w[method], "season_sign" => %w[sign]
    }.freeze
    # The library's other elements drawn at their size or standing in 3D
    # (map/drawing/footprint.ts, relief/furnishings.ts) publish the fields of
    # their card, which only say what they look like.
    SHAPED_KINDS = %w[steps footbridge sign nest_box perch].freeze

    def self.kind_properties(kind)
      return KIND_PROPERTIES[kind] if KIND_PROPERTIES.key?(kind)
      return LOOK_PROPERTIES[kind] if LOOK_PROPERTIES.key?(kind)

      element = MapElements.find(kind)
      element.fields.map(&:key) if element && (element.footprint || SHAPED_KINDS.include?(kind))
    end

    def initialize(map, options)
      @map = map
      @options = options
    end

    # What a plant still to plant keeps when its species is hidden
    # (`hide_planned_species`): where it stands, its strata (its colour) and
    # how it grows, never what it is (species, variety, number, name, months,
    # look, graft).
    ANONYMOUS_PLANT = {
      "speciesId" => nil, "varietyId" => nil, "name" => nil, "latinName" => nil, "number" => nil,
      "foliage" => nil, "plantType" => nil, "flowering" => [], "fruiting" => [], "exposures" => [], "soilMoisture" => [],
      "look" => nil, "graft" => nil, "measures" => nil, "crownForm" => nil
    }.freeze

    def build
      snapshot = {
        "format" => FORMAT,
        "taken_at" => Time.current.iso8601,
        "map" => map_data,
        "features" => features,
        "region_layer_keys" => region_layer_keys,
        "growth" => growth,
        "sectors" => sectors,
        # The variants whose project it shows (chosen, else retained), the
        # first one on arrival.
        "variant_ids" => variants.map(&:id),
        # Their names, for the visitor to switch, only when there are several
        # to switch between: one variant alone says nothing of the others.
        "variants" => (variants.map { |v| { "id" => v.id, "name" => v.name } } if variants.size > 1),
        # The newest drone view at publication, only when the owner shows it.
        "aerial_view_id" => (@map.aerial_views.ready.first&.id if @options["show_aerial_view"] && !place_hidden?)
      }
      if hide_planned_species?
        snapshot["planned_species_hidden"] = true
        # A plant or patch still to plant loses its own name on the plan too.
        hidden = @hidden_plant_ids || Set.new
        features.each { |feature| feature["properties"]["name"] = nil if hidden.include?(feature["id"]) }
      end
      PlaceVeil.new.apply!(snapshot) if place_hidden?
      snapshot
    end

    # Region layers that must stay private when networks are hidden: utility
    # networks (water, gas, electricity, ethernet) published by the region.
    def self.sensitive_region_layer?(layer)
      layer.options["sensitive"] == true || layer.options["network"] == true ||
        [ layer.key, layer.group_name ].compact.any? { |s| s.match?(/network|r[eé]seau/i) }
    end

    private
      def map_data
        data = {
          "stage" => @map.stage,
          "area_m2" => @map.area_m2,
          "boundary" => @map.geometry_geojson(:boundary),
          "center" => @map.center && [ @map.center.x, @map.center.y ],
          "zoom" => @map.zoom,
          "bbox" => @map.bbox,
          "region" => @map.region.as_inertia.deep_stringify_keys
        }
        unless @options["hide_address"] || place_hidden?
          data["address"] = @map.address
          data["parcels"] = @map.parcels
        end
        data["region"] = data["region"].slice("id") if place_hidden?
        data
      end

      def layers
        wanted = @options["feature_layers"]
        wanted -= %w[networks] if @options["hide_networks"]
        wanted
      end

      # What the publication shows of the project: the common part and the
      # own elements of the variants chosen (`variant_ids`) or, without a
      # choice, of the retained one (MapFeature.in_design).
      def design_scope
        @map.features.where(variant_id: [ nil, *variants.map(&:id) ])
      end

      def variants
        @variants ||= begin
          chosen = Array(@options["variant_ids"])
          found = chosen.empty? ? {} : @map.variants.where(id: chosen).index_by(&:id)
          picked = chosen.filter_map { found[_1] }
          picked.presence || @map.variants.retained.to_a
        end
      end

      def features
        @features ||= design_scope.active.where(layer: layers).where.not(kind: "sector").order(:id)
          .select { |feature| published?(feature) }.map { |feature| serialize(feature) }
      end

      # The sector analysis around the terrain, when the owner shows it to
      # present the design: the sun at the solstices and each accepted
      # sector (type, season, directions, the short name written along its
      # arc), never an AI's draft nor the notes on what it changes.
      def sectors
        return nil unless @options["show_sectors"] == true
        center = @map.center
        return nil unless center
        drawn = design_scope.active.where(kind: "sector").order(:id).filter_map do |feature|
          from, to = Sectors::Arc.directions(feature, [ center.x, center.y ])
          next unless from
          type = Sectors::Arc::TYPES.include?(feature.properties["sector_type"]) ? feature.properties["sector_type"] : "other"
          { "type" => type, "season" => feature.properties["sector_season"] || "all_year", "from_deg" => from, "to_deg" => to, "name" => feature.name }.compact
        end
        { "sun" => Sectors::Arc.sun(center.y).map { |s| s.transform_keys(&:to_s) }, "drawn" => drawn }
      end

      # What stands on the land today (Michael, 2026-10-24): anything still
      # a project (a house to come, a pond to dig, a plant not planted yet)
      # is a private intention, often before any permit, and leaves only
      # when the owner chooses to show the project (`show_planned`). An
      # element taken away (`removed_on`) is no longer there: never.
      def published?(feature)
        return false if feature.removed?
        @options["show_planned"] == true || !feature.planned?
      end

      def serialize(feature)
        properties = {
          "id" => feature.id, "layer" => feature.layer, "kind" => feature.kind,
          "name" => (feature.name unless zone?(feature) && !@options["show_zone_names"]), "style" => feature.style
        }
        properties.merge!(feature.properties.to_h.slice(*EARTHWORK_PROPERTIES)) if EARTHWORK_KINDS.include?(feature.kind)
        properties.merge!(feature.properties.to_h.slice(*PATH_PROPERTIES)) if PATH_KINDS.include?(feature.kind)
        properties.merge!(feature.properties.to_h.slice(*self.class.kind_properties(feature.kind)))
        properties["notes"] = feature.notes if @options["show_notes"]
        if @options["show_planned"] == true
          properties.merge!(situation(feature))
        elsif feature.plant? && feature.planted?
          # Without the project every plant shown is in the ground: say so,
          # or the visitor's « Aujourd'hui » would read it as still to plant
          # (map/scenario.ts) and show none (Michael, 2026-12-04).
          properties["planted_on"] = feature.planted_on.iso8601
        end
        # Which variant an element belongs to, for the visitor's switch.
        properties["variant_id"] = feature.variant_id if feature.variant_id && variants.size > 1
        { "type" => "Feature", "id" => feature.id, "geometry" => feature.geometry_geojson, "properties" => properties }
      end

      # When the project is shown, the visitor switches between the land
      # today and the project: each feature says where it stands, with the
      # same properties the editor reads (map/scenario.ts).
      def situation(feature)
        if feature.plant?
          feature.planted? ? { "planted_on" => feature.planted_on.iso8601 } : {}
        elsif feature.planned?
          { "planned" => true }
        elsif feature.to_remove?
          { "to_remove" => true }
        else
          {}
        end
      end

      # How the published plants grow (Relief::GrowingPlants), for the year
      # slider, the plants' numbered pastilles and the link preview: only the
      # plants and patches the snapshot shows, without their own names.
      def growth
        ids = features.map { |feature| feature["id"] }.to_set
        # One pass per variant: a patch's quantities depend on its variant.
        passes = (variants.presence || [ nil ]).map { |variant| Relief::GrowingPlants.new(@map, variant:).as_json }
        data = passes.first
        plants = passes.flat_map { _1[:plants] }.uniq { _1[:id] }.select { |plant| ids.include?(plant[:id]) }.map { |plant| plant.except(:ownName) }
        patches = passes.flat_map { _1[:patches] }.uniq { _1[:id] }.select { |patch| ids.include?(patch[:id]) }.map { |patch| patch.except(:name) }
        return nil if plants.empty? && patches.empty?
        result = { "today" => data[:today], "origin" => data[:origin], "plants" => plants, "patches" => patches }.deep_stringify_keys
        hide_planned_species? ? anonymize_planned(result) : result
      end

      def place_hidden? = @options["hide_place"] == true

      def hide_planned_species? = @options["show_planned"] == true && @options["hide_planned_species"] == true

      # The plants still to plant (as Deliverable::Plants sorts them: not a
      # tree already there, not in the ground by today) and every patch.
      def anonymize_planned(growth)
        @hidden_plant_ids = Set.new
        today = Date.current
        growth["plants"] = growth["plants"].map do |plant|
          next plant if in_ground?(plant, today)
          @hidden_plant_ids << plant["id"]
          anonymous(plant)
        end
        growth["patches"] = growth["patches"].map do |patch|
          @hidden_plant_ids << patch["id"]
          patch.merge("lines" => Array(patch["lines"]).map { |line| anonymous(line) })
        end
        growth
      end

      def in_ground?(plant, today)
        return true if plant["existing"] || plant["plantedLongAgo"]
        planted = plant["plantedOn"].presence && (Date.iso8601(plant["plantedOn"]) rescue nil)
        planted.present? && planted <= today
      end

      # Only the keys the row has, so that its shape stays the same.
      def anonymous(row) = row.merge(ANONYMOUS_PLANT.slice(*row.keys))

      # A named zone or path drawn with the « Zone » tool: its name often
      # carries the designer's notes, so it stays private unless shown.
      def zone?(feature) = feature.kind == "zone" || (feature.kind == "line" && feature.layer == "drawings")

      def region_layer_keys
        return [] if place_hidden?
        scope = @map.region.catalogue.enabled.where(key: @options["region_layers"])
        scope = scope.reject { |layer| self.class.sensitive_region_layer?(layer) } if @options["hide_networks"]
        scope.map(&:key)
      end
  end
end

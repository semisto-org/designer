# Everything the map editor needs to show a map's planting, in one read:
# the palette with its counters, the species and cultivars in use (for
# crowns and labels), each patch's composition and quantities, the plant
# list and the coherence alerts. Recomputed after every planting change.
class PlantingState
  attr_reader :map, :quantities

  # `prices: false` for someone who only reads the map: the palette's
  # prices and suppliers stay with the designers (PaletteItem::INTERNAL_FIELDS).
  def initialize(map, prices: true)
    @map = map
    @prices = prices
    @quantities = map.planted_quantities
  end

  def as_json(*)
    {
      zone: map.hardiness_zone, minTemperatureC: map.min_temperature_c, country: map.country_code,
      palette: palette_json,
      # Species drawn on the map that the palette doesn't hold yet: the
      # « Palette » panel lists them, so its list matches the table's.
      onMap: on_map_json,
      # An AI's proposals for the palette, waiting for a human (« Palette » panel).
      paletteDrafts: map.palette_drafts.includes(species: :common_names, variety: %i[common_names species]).map { _1.as_json(prices: @prices) },
      # An AI's draft plants too, so their panel names them before anyone accepts.
      species: quantities.species_index.merge(draft_species).transform_keys(&:to_s).transform_values(&:summary_json),
      varieties: quantities.variety_index.merge(draft_varieties).transform_keys(&:to_s).transform_values(&:summary_json),
      patches: patches_json,
      # The hedges that say their species.
      hedges: quantities.hedges.to_h { |hedge| [ hedge.feature.id.to_s, { total: hedge.lines.sum(&:quantity), items: hedge.lines.map { |line| line.item.as_json.merge(quantity: line.quantity) } } ] },
      strata: strata_json,
      list: PlantList.new(quantities).as_json,
      alerts: PlantingAlerts.new(quantities).as_json,
      growth: growth_json,
      # Support plants against productive ones, years 1, 5, 15 and 30.
      succession: SuccessionBalance.new(map, quantities).as_json
    }
  end

  private
    def palette_json
      quantities.palette.map do |item|
        slot = quantities.slot_for(item.key)
        item.as_json(prices: @prices).merge(planned: slot.planned, placed: slot.placed, planted: slot.planted)
      end
    end

    def on_map_json
      held = quantities.palette.reject(&:draft?).map(&:key)
      quantities.by_key.filter_map do |key, slot|
        species_id, variety_id = key
        next if slot.planned.zero? || held.include?(key) || held.include?([ species_id, nil ])
        species = quantities.species_index[species_id] or next
        variety = variety_id && quantities.variety_index[variety_id]
        {
          speciesId: species_id, varietyId: variety_id, planned: slot.planned,
          name: variety ? (variety.common_name || "#{species.common_name || species.latin_name} '#{variety.name}'") : (species.common_name || species.latin_name),
          latinName: variety&.full_latin_name || species.latin_name,
          strata: quantities.strata_for(key) || species.default_strata
        }
      end.sort_by { |row| row[:name].to_s.downcase }
    end

    def patches_json
      quantities.patches.to_h do |patch|
        lines = patch.lines.map do |line|
          line.item.as_json(prices: @prices).merge(
            effectiveStrata: line.strata, effectiveDensity: line.density, quantity: line.quantity,
            defaultDensity: StrataDensity.default_for(line.strata),
            densityRange: StrataDensity.range_for(line.strata)&.then { |r| [ r.min, r.max ] }
          )
        end
        [ patch.feature.id.to_s, { areaM2: patch.area_m2, total: patch.lines.sum(&:quantity), items: lines } ]
      end
    end

    # Adult size and years to maturity of each species/cultivar on the map,
    # keyed "speciesId:varietyId": the editor's time strip grows the crowns
    # from them (map/time, with the 3D view's curve).
    # An AI's draft plants count too: the strip shows them in the future.
    def growth_json
      keys = quantities.by_key.keys | quantities.palette.map(&:key) | draft_keys
      keys.filter_map do |species_id, variety_id|
        species = quantities.species_index[species_id] || draft_species[species_id]
        next unless species
        variety = variety_id && (quantities.variety_index[variety_id] || draft_varieties[variety_id])
        [ "#{species_id}:#{variety_id}", PlantGrowth.inputs(strata: quantities.strata_for([ species_id, variety_id ]) || species.default_strata, species:, variety:) ]
      end.to_h
    end

    def draft_keys
      @draft_keys ||= map.features.where(kind: PlantableFeature::PLANT, status: "draft").map { |f| [ f.plant_species_id, f.plant_variety_id ] }
    end

    def draft_species
      @draft_species ||= PlantSpecies.where(id: draft_keys.map(&:first) - quantities.species_index.keys).includes(:common_names).index_by(&:id)
    end

    def draft_varieties
      @draft_varieties ||= PlantVariety.where(id: draft_keys.filter_map(&:last) - quantities.variety_index.keys).includes(:common_names, :species).index_by(&:id)
    end

    # Plants planned per strata, every strata listed (the palette balance).
    def strata_json
      totals = PlantVocabulary::STRATA.index_with { 0 }
      quantities.by_key.each do |key, slot|
        strata = quantities.strata_for(key)
        totals[strata] += slot.planned if totals.key?(strata)
      end
      totals
    end
end

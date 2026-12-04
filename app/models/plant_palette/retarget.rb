# A palette line changing its species or cultivar, from the map's palette
# panel (Julie's coffee plant, noted as « Caféier » and now known by its
# variety): the line takes the new species or cultivar, and so does every
# plant drawn from it, the plants of the patches included (Michael,
# 2026-12-04: the plants follow, in the ground or not, with an undo).
#
# When the palette already holds the new species or cultivar, the line
# merges into it: its plants join that line and it goes. In a patch that
# already holds the new one, the counts add up.
#
#   retarget = PlantPalette::Retarget.new(map, item, species_id: 12, variety_id: 4, by: user)
#   retarget.run!   # => { item: <PaletteItem>, changed: { plants: 3, patches: 1 }, undo: { … } }
#   PlantPalette::Retarget.undo!(map, undo, by: user)
class PlantPalette::Retarget
  class Invalid < StandardError; end

  ITEM_FIELDS = PlantPalette::Batch::ITEM_FIELDS

  attr_reader :map

  def initialize(map, item, species_id:, variety_id: nil, variety_name: nil, by: nil)
    @map = map
    @item = item
    @species = PlantSpecies.visible_to(by).find_by(id: species_id)
    @variety_id = variety_id.presence&.to_i
    @variety_name = variety_name.to_s.squish.presence&.first(120)
    @by = by
  end

  def run!
    raise Invalid, I18n.t("plant_palette.errors.not_in_catalogue") unless @species
    variety = target_variety
    target = [ @species.id, variety&.id ]
    source = @item.key
    return { item: @item, changed: { plants: 0, patches: 0 }, undo: nil } if target == source

    undo = { items: [], patch_items: [], plants: [] }
    item = nil
    PaletteItem.transaction do
      undo[:plants] = retarget_plants(source, target)
      undo[:patch_items] = retarget_patch_items(source, target)
      existing = map.palette_items.where.not(id: @item.id).find_by(species_id: target.first, variety_id: target.last, variety_name: nil)
      undo[:items] << { id: @item.id, species_id: source.first, variety_id: source.last, destroyed: existing.present?, attributes: @item.attributes.slice(*ITEM_FIELDS) }
      if existing
        @item.destroy!
        item = existing
      else
        @item.update!(species_id: target.first, variety_id: target.last)
        item = @item
      end
    end
    { item:, changed: { plants: undo[:plants].size, patches: undo[:patch_items].map { _1[:feature_id] }.uniq.size }, undo: }
  rescue ActiveRecord::RecordInvalid => e
    raise Invalid, e.record.errors.full_messages.to_sentence
  end

  # Plays back what `run!` returned as `undo`.
  def self.undo!(map, undo, by: nil)
    undo = undo.to_h.deep_stringify_keys
    PaletteItem.transaction do
      Array(undo["items"]).each do |line|
        key = { species_id: line["species_id"], variety_id: line["variety_id"].presence }
        if line["destroyed"]
          next if map.palette_items.exists?(**key, variety_name: nil)
          map.palette_items.create!(key.merge(line["attributes"].to_h.slice(*ITEM_FIELDS)))
        elsif (item = map.palette_items.find_by(id: line["id"]))
          item.update!(key)
        end
      end
      Array(undo["patch_items"]).each do |line|
        if line["merged_into"]
          target = map.patch_items.find_by(id: line["merged_into"])
          target&.update!(count: line["target_count"])
          map.patch_items.create!(line.slice("map_feature_id", "species_id", "strata", "density", "count", "position").merge("variety_id" => line["variety_id"].presence))
        elsif (patch_item = map.patch_items.find_by(id: line["id"]))
          patch_item.update!(species_id: line["species_id"], variety_id: line["variety_id"].presence)
        end
      end
      Array(undo["plants"]).each do |line|
        plant = map.features.find_by(id: line["id"], kind: "plant") or next
        properties = plant.properties.merge("species_id" => line["species_id"])
        line["variety_id"].present? ? properties["variety_id"] = line["variety_id"] : properties.delete("variety_id")
        plant.update!(properties:, updated_by: by)
      end
    end
  rescue ActiveRecord::RecordInvalid => e
    raise Invalid, e.record.errors.full_messages.to_sentence
  end

  private
    # The cultivar asked for: by id (of that species), by name (found or
    # added to the catalogue, as when adding one), or none (the species).
    def target_variety
      if @variety_id
        @species.varieties.find_by(id: @variety_id) or raise Invalid, I18n.t("plant_palette.errors.not_in_catalogue")
      elsif @variety_name
        PlantVariety.find_or_create_named!(@species, @variety_name)
      end
    end

    def key_of(properties)
      variety = properties["variety_id"].to_s
      [ properties["species_id"].to_i, variety.match?(/\A\d+\z/) ? variety.to_i : nil ]
    end

    def retarget_plants(source, target)
      map.features.active.where(kind: "plant").where("properties->>'species_id' = ?", source.first.to_s).filter_map do |plant|
        next unless key_of(plant.properties) == source

        line = { id: plant.id, species_id: plant.properties["species_id"], variety_id: plant.properties["variety_id"] }
        properties = plant.properties.merge("species_id" => target.first)
        target.last ? properties["variety_id"] = target.last : properties.delete("variety_id")
        plant.update!(properties:, updated_by: @by)
        line
      end
    end

    def retarget_patch_items(source, target)
      map.patch_items.where(species_id: source.first, variety_id: source.last).map do |patch_item|
        line = { id: patch_item.id, feature_id: patch_item.map_feature_id, species_id: source.first, variety_id: source.last }
        same = map.patch_items.where(map_feature_id: patch_item.map_feature_id, species_id: target.first, variety_id: target.last).where.not(id: patch_item.id).first
        if same
          line.merge!(merged_into: same.id, target_count: same.count, map_feature_id: patch_item.map_feature_id,
                      strata: patch_item.strata, density: patch_item.density&.to_f, count: patch_item.count, position: patch_item.position)
          same.update!(count: same.count + patch_item.count) if same.count && patch_item.count
          patch_item.destroy!
        else
          patch_item.update!(species_id: target.first, variety_id: target.last)
        end
        line
      end
    end
end

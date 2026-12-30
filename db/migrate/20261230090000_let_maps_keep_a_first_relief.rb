# A map whose outline is not drawn yet gets a quick first relief around its
# address (Relief::FirstImport): a row of its own, `detail_key` "first",
# beside the real one (detail_key nil), so that no reader of `map.terrain`
# can ever take the one for the other.
class LetMapsKeepAFirstRelief < ActiveRecord::Migration[8.1]
  def up
    remove_index :map_terrains, name: "index_map_terrains_on_map_id"
    add_index :map_terrains, [ :map_id, :detail_key ], unique: true, nulls_not_distinct: true, where: "map_id IS NOT NULL",
              name: "index_map_terrains_on_map_id_and_detail_key"
  end

  def down
    # A first relief only serves until the outline is drawn: it can be asked for again.
    execute "DELETE FROM map_terrains WHERE map_id IS NOT NULL AND detail_key IS NOT NULL"
    remove_index :map_terrains, name: "index_map_terrains_on_map_id_and_detail_key"
    add_index :map_terrains, :map_id, unique: true, name: "index_map_terrains_on_map_id"
  end
end

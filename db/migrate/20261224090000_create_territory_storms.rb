# A past storm replayed on a commune's own land (Flood::Build), its water
# served hour by hour. `storm`: a key of the region's storms (« 2021-07 »);
# `scenario`: the land as it was, or with the territory's works in place.
class CreateTerritoryStorms < ActiveRecord::Migration[8.1]
  def change
    create_table :territory_storms do |t|
      t.references :territory, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.references :requested_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.string :storm, null: false
      t.string :scenario, null: false, default: "as_is"
      t.string :status, null: false, default: "pending"
      t.string :step
      t.integer :progress, null: false, default: 0
      t.integer :attempts, null: false, default: 0
      t.text :error
      t.datetime :queued_at
      t.datetime :started_at
      t.datetime :built_at
      # Where each piece is in the pack: { "hour/12" => [offset, length] }.
      t.jsonb :tile_index, null: false, default: {}
      t.jsonb :metadata, null: false, default: {}
      t.timestamps
      t.index %i[territory_id storm scenario], unique: true
    end
  end
end

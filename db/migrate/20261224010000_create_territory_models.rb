# A commune's detailed model (« maquette »), built once in the background from
# its region's LiDAR survey and served as tiles (Maquette::Build).
class CreateTerritoryModels < ActiveRecord::Migration[8.1]
  def change
    create_table :territory_models do |t|
      t.references :territory, null: false, foreign_key: { on_delete: :cascade }, index: { unique: true }
      t.references :requested_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.string :status, null: false, default: "pending"
      t.string :step
      t.integer :progress, null: false, default: 0
      t.integer :attempts, null: false, default: 0
      t.text :error
      t.datetime :queued_at
      t.datetime :started_at
      t.datetime :built_at
      # Where each tile is in the pack: { "trees/14/x/y" => [offset, length] }.
      t.jsonb :tile_index, null: false, default: {}
      t.jsonb :metadata, null: false, default: {}
      t.timestamps
    end
  end
end

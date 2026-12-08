class CreateMapInterventions < ActiveRecord::Migration[8.1]
  def change
    create_table :map_interventions do |t|
      t.references :map, null: false, foreign_key: { on_delete: :cascade }
      t.references :started_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.references :closed_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.references :map_document, foreign_key: { on_delete: :nullify }
      t.string :title, null: false
      t.text :notes
      t.bigint :person_ids, array: true, null: false, default: []
      t.datetime :started_at, null: false
      t.datetime :ended_at
      t.boolean :auto_closed, null: false, default: false
      t.timestamps
    end
    add_index :map_interventions, [ :map_id, :started_at ]
    # At most one intervention under way per map.
    add_index :map_interventions, :map_id, unique: true, where: "ended_at IS NULL", name: "index_map_interventions_one_open_per_map"
  end
end

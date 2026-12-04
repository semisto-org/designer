# Named layers of freehand ink (« Calques de croquis »): a designer sketches
# on as many sheets as they want, names them, and lays them over the map.
class CreateSketchLayers < ActiveRecord::Migration[8.1]
  def change
    create_table :sketch_layers do |t|
      t.references :map, null: false, foreign_key: { on_delete: :cascade }
      t.references :created_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.string :name, null: false
      t.integer :position, null: false, default: 0
      t.float :opacity, null: false, default: 1.0
      t.timestamps
    end
  end
end

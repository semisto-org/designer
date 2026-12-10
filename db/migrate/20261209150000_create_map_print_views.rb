# The framed views of a map's « Jeu de plans » (Eric, 2026-12-09): each
# sheet its own frame, scale and paper, optionally narrowed to one zone or
# patch whose plants alone it numbers and lists.
class CreateMapPrintViews < ActiveRecord::Migration[8.1]
  def change
    create_table :map_print_views do |t|
      t.references :map, null: false, foreign_key: { on_delete: :cascade }
      t.references :zone_feature, foreign_key: { to_table: :map_features, on_delete: :nullify }
      t.references :created_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.integer :position, null: false, default: 0
      t.string :title, null: false
      t.integer :scale, null: false
      t.string :paper, null: false, default: "A3"
      t.string :orientation, null: false, default: "landscape"
      t.float :longitude, null: false
      t.float :latitude, null: false
      t.timestamps
    end
  end
end

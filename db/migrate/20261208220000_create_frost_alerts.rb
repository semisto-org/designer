# « Me prévenir du gel » (Eric, December 2026: the donkeys of Les 4 Sources
# need hay when it freezes, so Béné wants to know four days before): one
# row per person and map, with how many days ahead.
class CreateFrostAlerts < ActiveRecord::Migration[8.1]
  def change
    create_table :frost_alerts do |t|
      t.references :user, null: false, foreign_key: true
      t.references :map, null: false, foreign_key: true
      t.integer :days_ahead, null: false, default: 4
      t.date :last_frost_on
      t.timestamps
    end
    add_index :frost_alerts, %i[user_id map_id], unique: true
  end
end

# The review of the plant catalogue by several people: who holds which
# species, what they decided so far, the question they asked a colleague; and
# what each page says about each value, not only the page that won.
class CreatePlantReviews < ActiveRecord::Migration[8.1]
  def change
    create_table :plant_reviews do |t|
      t.references :species, foreign_key: { to_table: :plant_species, on_delete: :nullify }
      t.references :user, foreign_key: { on_delete: :nullify }
      t.string :latin_name, null: false
      # The sheets taken together share this moment: a person's current lot.
      t.datetime :lot_at
      t.datetime :touched_at
      t.jsonb :decisions, null: false, default: {}
      t.text :question
      t.references :asked_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.datetime :asked_at
      t.text :answer
      t.references :answered_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.datetime :answered_at
      t.string :outcome
      t.datetime :finished_at
      # The sheet as it was before it was published, to reopen it.
      t.jsonb :before
      t.timestamps
    end
    add_index :plant_reviews, :species_id, unique: true, where: "finished_at IS NULL", name: "index_plant_reviews_open_per_species"
    add_index :plant_reviews, %i[user_id lot_at]

    add_column :plant_value_checks, :findings, :jsonb, null: false, default: []
    add_column :plant_field_sources, :excerpt, :text
    # What the photo shows (« flower », « fruit »), when it is known.
    add_column :plant_photos, :part, :string
    # A photo a reviewer took off the sheet: kept, so it is not fetched again.
    add_column :plant_photos, :hidden, :boolean, null: false, default: false
  end
end

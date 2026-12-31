# « La balade du client »: the stops someone composes in the 3D view, the
# frozen copy their client opens, and the secret address of each client.
class CreateClientWalks < ActiveRecord::Migration[8.1]
  def change
    create_table :client_walks do |t|
      t.references :map, null: false, index: { unique: true }, foreign_key: { on_delete: :cascade }
      # In order: where one looks from, the year, the season, a sentence (ClientWalk::Stop).
      t.jsonb :stops, null: false, default: []
      t.timestamps
    end

    # What a client sees (Walks::Snapshot), with its rasters attached: made
    # when the person looks at it as their client will, given as it is.
    create_table :client_walk_editions do |t|
      t.references :client_walk, null: false, foreign_key: { on_delete: :cascade }
      t.jsonb :snapshot, null: false, default: {}
      t.datetime :shared_at
      t.timestamps
    end

    # The address of the walk, apart from the conversation's: whoever has one does not have the other.
    add_column :client_guests, :walk_token, :string
    add_index :client_guests, :walk_token, unique: true
  end
end

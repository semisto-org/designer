# The key a hub's own app (My Semisto) reads its team's discussions with.
class CreateHubLinks < ActiveRecord::Migration[8.1]
  def change
    create_table :hub_links do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }, index: { unique: true }
      t.references :created_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.string :token_digest, null: false, index: { unique: true }
      t.string :token_hint, null: false
      t.datetime :last_used_at
      t.timestamps
    end
  end
end

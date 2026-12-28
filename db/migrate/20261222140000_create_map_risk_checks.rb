# « J'ai vu » on a risk of the « Risques extrêmes » panel (MapRiskCheck),
# shared by everyone on the map. Replaces the nightly e-mail about new risks:
# maps.risk_keys and maps.risks_checked_at are no longer read (ignored by the
# model, to be dropped by a later migration once this code is deployed).
class CreateMapRiskChecks < ActiveRecord::Migration[8.1]
  def change
    create_table :map_risk_checks do |t|
      t.references :map, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.references :user, foreign_key: { on_delete: :nullify }
      t.string :key, null: false
      t.string :severity, null: false
      t.bigint :feature_ids, array: true, default: [], null: false
      t.timestamps
      t.index %i[map_id key], unique: true
    end
  end
end

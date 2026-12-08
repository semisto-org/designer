# I02 (Eric, December 2026): the risks of a map already told to its
# designer (Risks::Watch), so that only a new one sends a word. Null until
# the first reading, which tells nobody.
class AddRiskKeysToMaps < ActiveRecord::Migration[8.1]
  def change
    add_column :maps, :risk_keys, :string, array: true
    add_column :maps, :risks_checked_at, :datetime
  end
end

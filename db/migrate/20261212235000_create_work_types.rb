# « Type de travail » of noted hours (Q01 of the day with Eric): eight kinds
# every team shares (TimeEntry::WORK_TYPES, in `time_entries.work_type`)
# and the team's own, added by an admin (`work_types`, archived, never
# deleted, so old hours keep theirs).
class CreateWorkTypes < ActiveRecord::Migration[8.1]
  def change
    create_table :work_types do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.string :name, null: false
      t.integer :position, null: false, default: 0
      t.datetime :archived_at
      t.timestamps
    end
    add_index :work_types, "organization_id, lower(name)", unique: true, name: "index_work_types_on_organization_and_name"

    add_column :time_entries, :work_type, :string
    add_reference :time_entries, :team_work_type, foreign_key: { to_table: :work_types, on_delete: :nullify }
  end
end

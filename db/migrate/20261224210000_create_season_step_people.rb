# Who works on a season step and for how many hours, against the hours each
# member of the team has in a week (SeasonSteps::Staffing, Teams::Workload).
class CreateSeasonStepPeople < ActiveRecord::Migration[8.1]
  def change
    create_table :season_step_people do |t|
      t.references :task, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.integer :minutes, null: false
      t.timestamps
      t.index %i[task_id user_id], unique: true
    end
    add_column :organization_memberships, :weekly_minutes, :integer
  end
end

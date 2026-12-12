# A feedback goes « En ligne » by itself once production runs a commit that
# cites it (Feedbacks::ReleaseWatch): when, which commit, the sentence that
# says what changed (fr / nl) and when the author opened it. `deployments`
# remembers each commit production ran, so a deploy is read once.
class AddReleaseToFeedbacks < ActiveRecord::Migration[8.1]
  def change
    change_table :feedbacks, bulk: true do |t|
      t.datetime :shipped_at
      t.string :shipped_commit
      t.jsonb :shipped_note, default: {}, null: false
      t.datetime :shipped_seen_at
    end
    add_index :feedbacks, :shipped_at

    create_table :deployments do |t|
      t.string :commit, null: false
      t.string :previous_commit
      t.bigint :feedback_ids, array: true, default: [], null: false
      t.datetime :checked_at
      t.timestamps
    end
    add_index :deployments, :commit, unique: true
  end
end

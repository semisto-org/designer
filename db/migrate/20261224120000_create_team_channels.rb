# « Messages »: the team's channels that belong to no project (« Général »
# and the ones members create), their messages, and the task a message of a
# discussion was turned into (« À voir sur place »).
class CreateTeamChannels < ActiveRecord::Migration[8.1]
  def change
    create_table :team_channels do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.references :created_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.string :name, null: false
      # The channel every team has, for everyone in it.
      t.boolean :general, null: false, default: false
      # Only the people of `team_channel_members`, instead of the whole team.
      t.boolean :restricted, null: false, default: false
      t.datetime :archived_at
      t.datetime :chat_digest_at
      t.timestamps
      t.index :organization_id, unique: true, where: "general", name: "index_team_channels_one_general"
    end

    create_table :team_channel_members do |t|
      t.references :team_channel, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.timestamps
      t.index %i[team_channel_id user_id], unique: true
    end

    create_table :team_messages do |t|
      t.references :team_channel, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.references :author, null: false, foreign_key: { to_table: :users }
      t.text :body, null: false
      t.bigint :mentioned_user_ids, array: true, null: false, default: []
      t.bigint :applauded_by_ids, array: true, null: false, default: []
      t.datetime :edited_at
      t.datetime :deleted_at
      t.timestamps
      t.index %i[team_channel_id created_at]
    end

    # One task per message at most; the message can go, the task stays.
    add_reference :tasks, :comment, foreign_key: { on_delete: :nullify }, index: { unique: true }
  end
end

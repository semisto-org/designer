# The team's discussion of a request (« Discussion de l'équipe »), until the
# request becomes a map: then ProjectRequests::MakeMap pours it into the
# map's own discussion. The free-text notes the team kept before become the
# thread's first message, with no author (« Notes de l'équipe »).
class CreateProjectRequestMessages < ActiveRecord::Migration[8.1]
  def up
    create_table :project_request_messages do |t|
      t.references :project_request, null: false, index: false, foreign_key: { on_delete: :cascade }
      t.references :author, foreign_key: { to_table: :users, on_delete: :nullify }
      t.text :body, null: false
      t.timestamps
    end
    add_index :project_request_messages, [ :project_request_id, :created_at ], name: "index_project_request_messages_on_request_and_time"

    execute <<~SQL
      INSERT INTO project_request_messages (project_request_id, body, created_at, updated_at)
      SELECT id, btrim(team_notes), COALESCE(status_changed_at, created_at), COALESCE(status_changed_at, created_at)
      FROM project_requests
      WHERE team_notes IS NOT NULL AND btrim(team_notes) <> ''
    SQL
  end

  def down
    drop_table :project_request_messages
  end
end

# « Avec le client »: a message can answer another one (Threaded) and be
# spoken (Voiced), as in the team's own discussions.
class AddThreadsAndVoiceToClientMessages < ActiveRecord::Migration[8.1]
  def change
    add_reference :client_messages, :parent, foreign_key: { to_table: :client_messages, on_delete: :nullify }, index: { where: "parent_id IS NOT NULL" }
    add_column :client_messages, :voice_seconds, :integer
    add_column :client_messages, :voice_peaks, :integer, array: true, default: [], null: false
  end
end

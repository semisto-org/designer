# « Répondre dans un fil »: a message of a map's live discussion or of a
# team's channel can answer another one (see the Threaded concern). A message
# whose first message is erased for good stands on its own again.
class AddThreadsToDiscussions < ActiveRecord::Migration[8.1]
  def change
    add_reference :comments, :parent, foreign_key: { to_table: :comments, on_delete: :nullify }, index: { where: "parent_id IS NOT NULL" }
    add_reference :team_messages, :parent, foreign_key: { to_table: :team_messages, on_delete: :nullify }, index: { where: "parent_id IS NOT NULL" }
  end
end

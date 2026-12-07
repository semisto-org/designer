# Versions of a map document: the files it carried before (« past »), a new
# file someone proposes and that is not shown yet (« proposed »), and a
# proposal turned down (« declined »). The current file stays on the
# document, so its private and public addresses never change.
class CreateMapDocumentVersions < ActiveRecord::Migration[8.1]
  def change
    create_table :map_document_versions do |t|
      t.references :map_document, null: false, foreign_key: { on_delete: :cascade }
      t.references :map, null: false, foreign_key: { on_delete: :cascade }
      t.integer :number
      t.string :status, null: false, default: "past"
      t.string :source, null: false, default: "human"
      t.text :note
      t.references :uploaded_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.datetime :uploaded_at, null: false
      t.references :decided_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.datetime :decided_at
      t.timestamps
    end
    add_index :map_document_versions, %i[map_document_id status]

    # The current file's own version number, author, source and note.
    add_column :map_documents, :version_number, :integer, null: false, default: 1
    add_reference :map_documents, :file_replaced_by, foreign_key: { to_table: :users, on_delete: :nullify }
    add_column :map_documents, :file_replaced_at, :datetime
    add_column :map_documents, :version_source, :string
    add_column :map_documents, :version_note, :text
  end
end

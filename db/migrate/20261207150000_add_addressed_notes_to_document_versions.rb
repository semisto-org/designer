# A proposed version can answer notes left on the document (« ces trois
# remarques sont traitées ») : accepting it resolves them, and each note
# remembers the version that answered it.
class AddAddressedNotesToDocumentVersions < ActiveRecord::Migration[8.1]
  def change
    add_column :map_document_versions, :addresses_note_ids, :bigint, array: true, default: [], null: false
    add_column :document_annotations, :resolved_in_version, :integer
  end
end

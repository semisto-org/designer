# Notes pinned on a page of a map document (« Commenter un PDF »): a box on
# the page, the text it covers, and the discussion that follows it.
class CreateDocumentAnnotations < ActiveRecord::Migration[8.1]
  def change
    create_table :document_annotations do |t|
      t.references :map, null: false, foreign_key: true
      t.references :map_document, null: false, index: false, foreign_key: { on_delete: :cascade }
      t.references :author, null: false, foreign_key: { to_table: :users }
      t.integer :page, null: false, default: 1
      # The box on the page, as fractions of its width and height: x, y, w, h.
      t.jsonb :rect, null: false, default: {}
      # The text the box covers, read by the browser from the PDF.
      t.text :quote
      # The file the note was written on: a later version leaves it behind.
      t.string :file_checksum
      t.datetime :resolved_at
      t.references :resolved_by, foreign_key: { to_table: :users }
      t.timestamps
    end
    add_index :document_annotations, [ :map_document_id, :page ]
  end
end

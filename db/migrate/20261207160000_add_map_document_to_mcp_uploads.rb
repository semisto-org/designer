# A large document sent from the « Documents » library travels in parts like
# a large video (McpUpload, kind "web_document"): what was typed with it
# waits in `photo_params`, and the document it became is read back by the
# browser through `map_document`.
class AddMapDocumentToMcpUploads < ActiveRecord::Migration[8.1]
  def change
    add_reference :mcp_uploads, :map_document, foreign_key: { on_delete: :nullify }, index: false
  end
end

require "test_helper"
require "test_helpers/mcp_test_helper"

# The user's AI reads the notes the team pinned on a document's pages, to sum
# up a review or prepare a new version that answers them.
class McpDocumentNotesTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
    @doc = @map.documents.new(uploaded_by: users(:michael))
    @doc.file.attach(io: file_fixture("rapport_labo.pdf").open, filename: "rapport_labo.pdf", content_type: "application/pdf")
    @doc.save!
    @open = @doc.annotations.create!(author: users(:alice), page: 2, rect: { x: 0.1, y: 0.4, w: 0.5, h: 0.1 }, quote: "pH : 6,2")
    @open.comments.create!(author: users(:alice), body: "Ce pH me semble bas")
    @open.comments.create!(author: users(:michael), body: "C'est la mesure de 2024")
    @done = @doc.annotations.create!(author: users(:michael), page: 1, rect: { x: 0, y: 0.1, w: 0.5, h: 0.1 })
    @done.comments.create!(author: users(:michael), body: "Titre à changer")
    @done.resolve!(users(:michael))
  end

  test "list_document_notes reads the open notes with their passage and discussion" do
    data, error = call_tool(personal_token(users(:alice)), "list_document_notes", { map_id: @map.id, document_id: @doc.id })
    refute error, data
    assert_equal 1, data["open"]
    assert_equal 1, data["resolved"]
    note = data["notes"].sole
    assert_equal 2, note["page"]
    assert_equal "pH : 6,2", note["quote"]
    assert_equal [ "Ce pH me semble bas", "C'est la mesure de 2024" ], note["messages"].map { _1["body"] }
    assert_match "/maps/#{@map.id}/documents?open=#{@doc.id}&note=#{@open.id}", note["link"]

    all, = call_tool(personal_token(users(:alice)), "list_document_notes", { map_id: @map.id, document_id: @doc.id, include_resolved: true })
    assert_equal [ @done.id, @open.id ], all["notes"].map { _1["id"] }
    assert all["notes"].first["resolved"]
  end

  test "someone outside the map reads nothing" do
    _, error = call_tool(personal_token(users(:bob)), "list_document_notes", { map_id: @map.id, document_id: @doc.id })
    assert error
  end
end

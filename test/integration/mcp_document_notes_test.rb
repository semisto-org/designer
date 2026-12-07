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

  def send_upload(file, type)
    bytes = file_fixture(file).binread
    data, error = call_tool(personal_token(users(:michael)), "create_upload", { map_id: @map.id, files: [
      { kind: "document", filename: file, byte_size: bytes.bytesize, checksum: Digest::MD5.base64digest(bytes), content_type: type }
    ] })
    flunk(data) if error
    upload = data["uploads"].first
    put URI(upload["upload_url"]).request_uri, params: bytes, headers: upload["headers"]
    upload["signed_id"]
  end

  test "a version proposed for the notes says which ones it answers; accepting it resolves them" do
    owner = personal_token(users(:michael))
    data, error = call_tool(owner, "add_document_version", {
      map_id: @map.id, document_id: @doc.id, signed_id: send_upload("rapport_labo.pdf", "application/pdf"),
      note: "pH remis en contexte", addresses_note_ids: [ @open.id ]
    })
    refute error, data
    assert_equal [ @open.id ], data["addresses_note_ids"]
    version = MapDocumentVersion.find(data["proposed_version_id"])
    assert_equal [ @open.id ], version.addresses_note_ids
    refute @open.reload.resolved?, "nothing changes before a decision"

    notes, = call_tool(owner, "list_document_notes", { map_id: @map.id, document_id: @doc.id })
    assert_equal [ version.id ], notes["notes"].sole["answered_by_proposals"]
    assert notes["next_step"]

    @doc.accept_version!(version, by: users(:alice))
    @open.reload
    assert @open.resolved?
    assert_equal users(:alice), @open.resolved_by
    assert_equal 2, @open.resolved_in_version
    after, = call_tool(owner, "list_document_notes", { map_id: @map.id, document_id: @doc.id, include_resolved: true })
    assert_equal 2, after["notes"].find { _1["id"] == @open.id }["resolved_in_version"]
    assert_nil after["next_step"]
  end

  test "notes of another document are refused; replace resolves them at once" do
    owner = personal_token(users(:michael))
    other = @map.documents.new(uploaded_by: users(:michael))
    other.file.attach(io: file_fixture("rapport_labo.pdf").open, filename: "autre.pdf", content_type: "application/pdf")
    other.save!
    stranger = other.annotations.create!(author: users(:alice), page: 1, rect: { x: 0, y: 0, w: 0.2, h: 0.1 })
    signed_id = send_upload("rapport_labo.pdf", "application/pdf")
    _, error = call_tool(owner, "add_document_version", {
      map_id: @map.id, document_id: @doc.id, signed_id:, note: "x", addresses_note_ids: [ stranger.id ]
    })
    assert error

    data, error = call_tool(owner, "add_document_version", {
      map_id: @map.id, document_id: @doc.id, signed_id:, note: "Corrigé", mode: "replace", addresses_note_ids: [ @open.id ]
    })
    refute error, data
    assert_equal [ @open.id ], data["resolved_note_ids"]
    assert_equal 2, @open.reload.resolved_in_version
    assert_equal users(:michael), @open.resolved_by
  end
end

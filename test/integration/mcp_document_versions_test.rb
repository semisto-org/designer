require "test_helper"
require "test_helpers/mcp_test_helper"

# The AI puts a new version of a document forward (or in place, when asked),
# and reads the document's versions.
class McpDocumentVersionsTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
    @owner = personal_token(users(:michael))
    @viewer = personal_token(users(:alice))
    @page = MapDocument.build_markdown(map: @map, title: "Compte rendu", content: "# Visite\n\nTrois saules.", by: users(:michael))
    @page.save!
  end

  def send_upload(file, type)
    bytes = file_fixture(file).binread
    data, error = call_tool(@owner, "create_upload", { map_id: @map.id, files: [
      { kind: "document", filename: file, byte_size: bytes.bytesize, checksum: Digest::MD5.base64digest(bytes), content_type: type }
    ] })
    flunk(data) if error
    upload = data["uploads"].first
    put URI(upload["upload_url"]).request_uri, params: bytes, headers: upload["headers"]
    assert_response :no_content
    upload["signed_id"]
  end

  test "a new text is proposed by default; the page changes only once accepted" do
    data, error = call_tool(@owner, "add_document_version", {
      map_id: @map.id, document_id: @page.id, content: "# Visite\n\nQuatre saules.", note: "Un saule oublié"
    })
    refute error, data
    assert data["proposed_version_id"]
    assert_equal 1, data["pending_versions"]
    assert_includes @page.reload.markdown_content, "Trois saules"
    version = MapDocumentVersion.find(data["proposed_version_id"])
    assert_equal "ai", version.source
    assert_equal "Un saule oublié", version.note

    read, error = call_tool(@owner, "get_document", { map_id: @map.id, document_id: @page.id, version_id: version.id })
    refute error
    assert_includes read["text"], "Quatre saules"
    assert_equal "proposed", read.dig("reading_version", "status")

    @page.accept_version!(version, by: users(:michael))
    assert_includes @page.reload.markdown_content, "Quatre saules"
    assert_equal "ai", @page.version_source
    read, = call_tool(@owner, "get_document", { map_id: @map.id, document_id: @page.id })
    assert_equal 2, read["version"]
    assert_equal [ [ "past", 1 ] ], read["versions"].map { [ _1["status"], _1["number"] ] }
  end

  test "replace puts an uploaded file in place at once, the former one in the history" do
    signed_id = send_upload("rapport_labo.pdf", "application/pdf")
    data, error = call_tool(@owner, "add_document_version", {
      map_id: @map.id, document_id: @page.id, signed_id:, note: "Le compte rendu signé", mode: "replace"
    })
    refute error, data
    assert_equal "rapport_labo.pdf", @page.reload.file.filename.to_s
    assert_equal 2, @page.version_number
    assert_equal "Le compte rendu signé", @page.version_note
    assert @page.versions.past.sole.file.attached?

    _, error = call_tool(@owner, "add_document_version", { map_id: @map.id, document_id: @page.id, signed_id:, note: "Encore" })
    assert error, "an upload is attached once"
  end

  test "content only for Markdown, one source at a time, editors only, proposals hidden from readers" do
    pdf = @map.documents.new(uploaded_by: users(:michael))
    pdf.file.attach(io: file_fixture("rapport_labo.pdf").open, filename: "rapport.pdf", content_type: "application/pdf")
    pdf.save!
    _, error = call_tool(@owner, "add_document_version", { map_id: @map.id, document_id: pdf.id, content: "texte", note: "x" })
    assert error
    _, error = call_tool(@owner, "add_document_version", { map_id: @map.id, document_id: @page.id, note: "x" })
    assert error
    _, error = call_tool(@viewer, "add_document_version", { map_id: @map.id, document_id: @page.id, content: "texte", note: "x" })
    assert error

    proposal = @page.propose_version!({ io: StringIO.new("brouillon"), filename: "compte-rendu.md", content_type: "text/markdown" }, by: users(:michael))
    read, error = call_tool(@viewer, "get_document", { map_id: @map.id, document_id: @page.id })
    refute error
    assert_nil read["versions"]
    _, error = call_tool(@viewer, "get_document", { map_id: @map.id, document_id: @page.id, version_id: proposal.id })
    assert error
  end
end

require "test_helper"
require_relative "../../test_helpers/soil_photos_helper"

# A new version of a document replaces its file at the same addresses, the
# former file stays in its history; a proposed version waits for an editor.
class Maps::DocumentVersionsControllerTest < ActionDispatch::IntegrationTest
  include SoilPhotosHelper
  include ActiveJob::TestHelper

  setup do
    @map = maps(:ahinvaux)
    @doc = @map.documents.new(uploaded_by: users(:michael), title: "Plan du verger", tags: [ "Plans" ])
    @doc.file.attach(io: file_fixture("rapport_labo.pdf").open, filename: "plan-v1.pdf", content_type: "application/pdf")
    @doc.save!
    @doc.update!(public_link: true)
  end

  def upload(name = "analyse_sol.pdf", type = "application/pdf", as: name)
    Rack::Test::UploadedFile.new(file_fixture(name), type, original_filename: as)
  end

  test "replacing keeps the document, its tags and its links, and puts the former file in the history" do
    sign_in_as users(:michael)
    token = @doc.share_token
    old_blob = @doc.file.blob
    get map_documents_path(@map), headers: json_headers
    old_preview = response.parsed_body["documents"].find { _1["id"] == @doc.id }["previewUrl"]
    post map_document_versions_path(@map, @doc), params: { version: { file: upload(as: "plan-v2.pdf"), note: "Après la visite" } }
    assert_response :created
    body = response.parsed_body
    assert_equal @doc.id, body.dig("document", "id")
    assert_equal 2, body.dig("document", "versionNumber")
    assert_equal "Après la visite", body.dig("document", "versionNote")
    assert_equal "plan-v2.pdf", body.dig("document", "filename")
    assert_equal [ "Plans" ], body.dig("document", "tags")
    assert_equal "Plan du verger", body.dig("document", "title")
    # The browser keeps the file route's redirect a few minutes: the address
    # changes with the file, or the former version would still show.
    refute_equal old_preview, body.dig("document", "previewUrl")
    assert_includes body.dig("document", "previewUrl"), "v=#{@doc.reload.file.blob_id}"

    @doc.reload
    assert_equal token, @doc.share_token, "the public link stays the same"
    assert_equal "plan-v2.pdf", @doc.file.filename.to_s
    past = @doc.versions.past.sole
    assert_equal 1, past.number
    assert_equal old_blob, past.file.blob, "the former file is kept, not copied"
    assert_equal users(:michael), past.uploaded_by
    assert_equal [ { "number" => 1, "status" => "past", "filename" => "plan-v1.pdf" } ],
      body["versions"].map { _1.slice("number", "status", "filename") }

    # The former file survives the purge of the replaced attachment.
    perform_enqueued_jobs only: ActiveStorage::PurgeJob
    assert ActiveStorage::Blob.exists?(old_blob.id)
    get file_map_document_version_path(@map, @doc, past, size: "download")
    assert_response :redirect

    # The public address serves the new file.
    get shared_document_path(token)
    assert_response :redirect
  end

  test "a reader sees the history but no proposal, and changes nothing" do
    proposal = @doc.propose_version!(upload, by: users(:michael), note: "Brouillon", source: "ai")
    @doc.replace_file!(upload(as: "plan-v2.pdf"), by: users(:michael))
    sign_in_as users(:alice)
    get map_document_versions_path(@map, @doc), headers: json_headers
    assert_response :success
    assert_equal %w[past], response.parsed_body["versions"].map { _1["status"] }
    get file_map_document_version_path(@map, @doc, proposal)
    assert_response :not_found
    post map_document_versions_path(@map, @doc), params: { version: { file: upload } }, headers: json_headers
    assert_response :forbidden
    post accept_map_document_version_path(@map, @doc, proposal), headers: json_headers
    assert_response :forbidden
  end

  test "a proposed version changes nothing until an editor accepts it" do
    sign_in_as users(:michael)
    post map_document_versions_path(@map, @doc), params: { version: { file: upload(as: "plan-v2.pdf"), note: "Corrigé", proposed: "true" } }
    assert_response :created
    assert_equal "plan-v1.pdf", @doc.reload.file.filename.to_s
    assert_equal 1, response.parsed_body.dig("document", "pendingVersions")
    proposal = @doc.versions.proposed.sole

    post accept_map_document_version_path(@map, @doc, proposal), headers: json_headers
    assert_response :success
    @doc.reload
    assert_equal "plan-v2.pdf", @doc.file.filename.to_s
    assert_equal "Corrigé", @doc.version_note
    assert_equal 2, @doc.version_number
    assert_equal 0, @doc.pending_versions_count
    refute MapDocumentVersion.exists?(proposal.id)
    assert_equal [ 1 ], @doc.versions.past.pluck(:number)

    post accept_map_document_version_path(@map, @doc, @doc.versions.past.sole), headers: json_headers
    assert_response :unprocessable_entity
  end

  test "a declined proposal stays aside; a former version comes back without losing the current one" do
    sign_in_as users(:michael)
    proposal = @doc.propose_version!(upload, by: users(:michael), note: "Autre idée")
    post decline_map_document_version_path(@map, @doc, proposal), headers: json_headers
    assert_response :success
    assert proposal.reload.declined?
    assert_equal users(:michael), proposal.decided_by
    assert_equal "plan-v1.pdf", @doc.reload.file.filename.to_s

    @doc.replace_file!(upload(as: "plan-v2.pdf"), by: users(:michael))
    first = @doc.versions.past.find_by!(number: 1)
    post restore_map_document_version_path(@map, @doc, first), headers: json_headers
    assert_response :success
    @doc.reload
    assert_equal "plan-v1.pdf", @doc.file.filename.to_s
    assert_equal 3, @doc.version_number
    assert_equal [ 2, 1 ], @doc.versions.past.order(number: :desc).pluck(:number)

    delete map_document_version_path(@map, @doc, first), headers: json_headers
    assert_response :success
    assert_equal [ 2 ], @doc.versions.past.pluck(:number)
    assert_equal "plan-v1.pdf", @doc.reload.file.filename.to_s, "deleting a history entry leaves the current file"
    perform_enqueued_jobs only: ActiveStorage::PurgeJob
    assert @doc.reload.file.blob.service.exist?(@doc.file.blob.key)
  end

  test "a new version is refused when the map's storage is full, and nothing changes" do
    sign_in_as users(:michael)
    with_billing_enabled do
      # The free plan's gigabyte is all taken by the current file.
      @doc.file.blob.update_column(:byte_size, 1.gigabyte)
      post map_document_versions_path(@map, @doc), params: { version: { file: upload(as: "plan-v2.pdf") } }
    end
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["message"], "plus de place"
    assert_equal "plan-v1.pdf", @doc.reload.file.filename.to_s
    assert_empty @doc.versions
  end

  test "deleting the document takes its versions with it" do
    @doc.replace_file!(upload(as: "plan-v2.pdf"), by: users(:michael))
    assert_difference -> { MapDocumentVersion.count }, -1 do
      @doc.destroy!
    end
  end
end

require "test_helper"
require_relative "../../test_helpers/soil_photos_helper"

# A large document from the « Documents » library: announced, sent in parts
# small enough for Cloudflare (which refuses any request over 100 MB), put
# together in the background, then read back.
class Maps::DocumentUploadsControllerTest < ActionDispatch::IntegrationTest
  include SoilPhotosHelper
  include ActiveJob::TestHelper

  setup do
    @map = maps(:ahinvaux)
    @bytes = file_fixture("rapport_scanne.pdf").binread
    McpUpload.web_photo_part_size = 1000
  end

  teardown { McpUpload.web_photo_part_size = 8.megabytes }

  def announce(byte_size: @bytes.bytesize, filename: "Relevé 3D.pdf", document_id: nil)
    post map_document_uploads_path(@map), params: { file: { filename:, byte_size:, content_type: "application/pdf" }, document_id: }.compact, as: :json
  end

  def existing_document
    doc = @map.documents.new(uploaded_by: users(:michael), title: "Plan du verger", tags: [ "Plans" ])
    doc.file.attach(io: file_fixture("rapport_labo.pdf").open, filename: "plan-v1.pdf", content_type: "application/pdf")
    doc.save!
    doc
  end

  def part_count = (@bytes.bytesize / 1000.0).ceil

  def send_parts(upload, bytes = @bytes)
    (1..upload["partCount"]).each do |n|
      chunk = bytes.byteslice((n - 1) * upload["partSize"], upload["partSize"])
      put "#{upload['partsUrl']}/#{n}", params: chunk, headers: { "Content-Type" => "application/octet-stream", "Content-MD5" => Digest::MD5.base64digest(chunk) }
      assert_response :no_content
    end
  end

  test "an editor sends a document in parts; it lands in the library with what was typed" do
    sign_in_as users(:michael)
    announce
    assert_response :created
    upload = response.parsed_body["upload"]
    assert_equal [ part_count, 1000 ], upload.values_at("partCount", "partSize")
    send_parts(upload)

    post complete_map_document_upload_path(@map, upload["id"]), params: {
      checksum: Digest::MD5.base64digest(@bytes),
      document: { title: "Relevé 3D", tags: [ "Plans" ], thumbnail: fixture_file_upload("terrain.jpg", "image/jpeg") }
    }
    assert_response :accepted
    assert_equal "processing", response.parsed_body["status"]

    perform_enqueued_jobs(only: DocumentUploadJob)
    get map_document_upload_path(@map, upload["id"]), as: :json
    body = response.parsed_body
    assert_equal "done", body["status"]
    document = @map.documents.find(body.dig("document", "id"))
    assert_equal [ "Relevé 3D", [ "Plans" ], "library", users(:michael) ], [ document.title, document.tags, document.origin, document.uploaded_by ]
    assert_equal @bytes, document.file.download
    assert document.thumbnail.attached?
    upload_row = McpUpload.find(upload["id"])
    assert upload_row.attached?
    assert_empty (1..part_count).select { upload_row.blob.service.exist?(upload_row.part_key(_1)) }, "parts are gone once put together"
  end

  test "a file joined to a message stays out of the library" do
    sign_in_as users(:michael)
    announce
    upload = response.parsed_body["upload"]
    send_parts(upload)
    post complete_map_document_upload_path(@map, upload["id"]), params: { checksum: Digest::MD5.base64digest(@bytes), document: { origin: "chat" } }, as: :json
    perform_enqueued_jobs(only: DocumentUploadJob)
    document = McpUpload.find(upload["id"]).map_document
    assert_equal [ "chat", false ], [ document.origin, document.in_library ]
  end

  test "a file that does not match its MD5 is refused, and says so" do
    sign_in_as users(:michael)
    announce
    upload = response.parsed_body["upload"]
    send_parts(upload)
    post complete_map_document_upload_path(@map, upload["id"]), params: { checksum: Digest::MD5.base64digest("autre chose") }, as: :json
    perform_enqueued_jobs(only: DocumentUploadJob)
    get map_document_upload_path(@map, upload["id"]), as: :json
    assert_equal [ "failed", I18n.t("documents.errors.checksum_mismatch") ], response.parsed_body.values_at("status", "message")
    assert_not @map.all_documents.exists?
  end

  test "complete before every part arrived names the missing ones" do
    sign_in_as users(:michael)
    announce
    upload = response.parsed_body["upload"]
    put "#{upload['partsUrl']}/1", params: @bytes.byteslice(0, 1000), headers: { "Content-Type" => "application/octet-stream" }
    post complete_map_document_upload_path(@map, upload["id"]), params: { checksum: Digest::MD5.base64digest(@bytes) }, as: :json
    assert_response :unprocessable_content
    assert_equal (2..part_count).to_a, response.parsed_body["missing"]
    assert_no_enqueued_jobs only: DocumentUploadJob
  end

  test "refused before a byte travels when heavier than the library takes" do
    sign_in_as users(:michael)
    announce(byte_size: 300.megabytes)
    assert_response :unprocessable_content
    assert_match "200 Mo", response.parsed_body["message"]
    assert_equal 0, McpUpload.count
  end

  test "a viewer cannot send nor follow an upload" do
    sign_in_as users(:michael)
    announce
    id = response.parsed_body.dig("upload", "id")
    sign_in_as users(:alice)
    announce
    assert_response :forbidden
    get map_document_upload_path(@map, id), as: :json
    assert_response :forbidden
  end

  test "a heavy new version travels in parts and replaces the file, the former one in the history" do
    sign_in_as users(:michael)
    doc = existing_document
    old_blob = doc.file.blob
    announce(document_id: doc.id, filename: "plan-v2.pdf")
    assert_response :created
    upload = response.parsed_body["upload"]
    send_parts(upload)
    post complete_map_document_upload_path(@map, upload["id"]), params: {
      checksum: Digest::MD5.base64digest(@bytes), version: { note: "Après la visite", thumbnail: fixture_file_upload("terrain.jpg", "image/jpeg") }
    }
    assert_response :accepted
    perform_enqueued_jobs(only: DocumentUploadJob)

    get map_document_upload_path(@map, upload["id"]), as: :json
    assert_equal [ "done", doc.id ], [ response.parsed_body["status"], response.parsed_body.dig("document", "id") ]
    doc.reload
    assert_equal [ 2, "Après la visite", "plan-v2.pdf", users(:michael) ], [ doc.version_number, doc.version_note, doc.file.filename.to_s, doc.file_replaced_by ]
    assert_equal @bytes, doc.file.download
    assert doc.thumbnail.attached?
    assert_equal [ old_blob.id ], doc.versions.past.map { _1.file.blob_id }
    assert_equal 1, @map.all_documents.count, "no second document"
  end

  test "a heavy new version can wait as a proposal" do
    sign_in_as users(:michael)
    doc = existing_document
    announce(document_id: doc.id)
    upload = response.parsed_body["upload"]
    send_parts(upload)
    post complete_map_document_upload_path(@map, upload["id"]), params: { checksum: Digest::MD5.base64digest(@bytes), version: { proposed: "true", note: "À relire" } }, as: :json
    perform_enqueued_jobs(only: DocumentUploadJob)
    doc.reload
    assert_equal 1, doc.version_number
    proposal = doc.versions.proposed.sole
    assert_equal [ "À relire", @bytes ], [ proposal.note, proposal.file.download ]
  end

  test "a new version for a document of another map is refused" do
    sign_in_as users(:michael)
    other = Map.create!(name: "Ailleurs", owner: users(:michael), region: regions(:wallonia))
    doc = other.documents.new(uploaded_by: users(:michael), title: "Ailleurs")
    doc.file.attach(io: file_fixture("rapport_labo.pdf").open, filename: "a.pdf", content_type: "application/pdf")
    doc.save!(validate: false)
    announce(document_id: doc.id)
    assert_response :not_found
    assert_equal 0, McpUpload.count
  end
end

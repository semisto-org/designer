require "test_helper"

class Imports::MySemisto::ProjectImporterTest < ActiveSupport::TestCase
  include ActionMailer::TestHelper

  HOST = "https://my.semisto.test/api/v1".freeze
  FILES = "https://files.my.semisto.test/rails/active_storage/blobs".freeze
  PDF = "%PDF-1.4\n%%EOF\n".freeze
  PLAN = "%PDF-1.4\nplan\n%%EOF\n".freeze

  setup do
    @map = maps(:ahinvaux)
    @michael = users(:michael)
    @people = [
      { id: 1, name: "Michael Hulet", first_name: "Michael", email: "MICHAEL@example.org" },
      { id: 8, name: "Antoine Vilain", first_name: "Antoine", email: "a.vilain@semisto.test" }
    ]
    @recordings = {
      "Vault" => [ rec(49, "Vault", "Docs et fichiers"), rec(50, "Vault", "Esquisses", parent_id: 49) ],
      "Upload" => [ rec(100, "Upload", "analyse-sol.pdf", parent_id: 50, file: file("analyse-sol.pdf", PDF, 100)) ],
      "Document" => [
        rec(200, "Document", "Compte rendu de visite", parent_id: 49,
            body: "<p>Le sol est <strong>argileux</strong>.</p><action-text-attachment sgid=\"x\"><figure>plan</figure></action-text-attachment>",
            attachments: [ file("plan.pdf", PLAN, 200) ]),
        rec(201, "Document", "Reprise depuis Notion : Chiny", parent_id: 49, body: "<p>Journal</p>")
      ],
      "CloudLink" => [ rec(300, "CloudLink", "Relevé du géomètre", parent_id: 49, cloud_link: { url: "https://drive.google.com/file/d/abc/view" }) ],
      "Todolist" => [ rec(400, "Todolist", "Visite du terrain") ],
      "Todo" => [
        rec(401, "Todo", "Analyser le sol", parent_id: 400, position: 1,
            todo: { due_on: "2025-04-01", completed: false, assignees: [ { id: 7, name: "Sara Delhez" }, { id: 1, name: "Michael Hulet" } ] }),
        rec(402, "Todo", "Prendre les photos", parent_id: 400, position: 2,
            todo: { completed: true, completed_at: "2025-03-10T09:00:00+01:00", assignees: [] }),
        rec(403, "Todo", "Photos du talus", parent_id: 402, todo: { completed: false, assignees: [] })
      ]
    }
    stub_api
  end

  test "a dry run writes nothing and tells what would happen" do
    report = nil
    assert_no_difference -> { MapDocument.count } do
      assert_no_difference -> { Task.count } do
        assert_no_difference -> { ImportRecord.count } do
          report = importer.call
        end
      end
    end
    text = report.to_s
    assert_match "Simulation : rien n'est écrit.", text
    assert_match "Fichiers à copier dans la bibliothèque : 2", text
    assert_match "Documents My Semisto à reprendre comme pages de texte : 1", text
    assert_match "Liens à rassembler dans la page « Liens repris de My Semisto » : 1", text
    assert_match "Tâches à créer : 3, dont 2 encore à faire", text
    assert_match "Fichier : analyse-sol.pdf (dossier : Esquisses)", text
    assert_no_match(/—/, text)
  end

  test "a real run copies the files into the library, with their folder and date" do
    run_import
    document = @map.documents.find_by!(title: "analyse-sol")
    assert_equal [ "Esquisses" ], document.tags
    assert_equal "library", document.origin
    assert_equal Time.zone.parse("2025-03-01T10:00:00+01:00"), document.created_at
    assert_equal @michael, document.uploaded_by
    assert_equal PDF, document.file.download
    assert @map.documents.exists?(title: "plan")
  end

  test "a document's text becomes a Markdown page, the Notion journal is left out" do
    run_import
    page = @map.documents.find_by!(title: "Compte rendu de visite")
    assert page.editable_markdown?
    assert_includes page.markdown_content, "argileux"
    assert_not_includes page.markdown_content, "action-text-attachment"
    assert_not @map.documents.exists?(title: "Reprise depuis Notion : Chiny")
  end

  test "links gather in one page" do
    run_import
    page = @map.documents.find_by!(title: "Liens repris de My Semisto")
    assert_includes page.markdown_content, "[Relevé du géomètre](https://drive.google.com/file/d/abc/view)"
  end

  test "to-dos keep their list, dates, completion and the assignee who takes part in the map" do
    assert_no_emails { run_import }
    list = @map.task_lists.find_by!(name: "Visite du terrain")
    soil = list.tasks.find_by!(title: "Analyser le sol")
    assert_equal @michael, soil.assignee
    assert_equal Date.new(2025, 4, 1), soil.due_on
    assert_equal "Attribuée dans My Semisto à Sara Delhez.", soil.notes
    photos = list.tasks.find_by!(title: "Prendre les photos")
    assert_equal Time.zone.parse("2025-03-10T09:00:00+01:00"), photos.completed_at
    assert list.tasks.exists?(title: "Photos du talus"), "a sub-task goes to its to-do's list"
  end

  test "a second run imports nothing more" do
    run_import
    assert_no_difference [ -> { MapDocument.count }, -> { Task.count }, -> { ImportRecord.count } ] do
      text = run_import.to_s
      assert_match "Déjà repris lors d'un passage précédent : 7", text
    end
  end

  test "what the map already holds is not copied again" do
    @map.task_lists.create!(name: "Notion").tasks.create!(map: @map, title: "  analyser LE sol ")
    blob = ActiveStorage::Blob.create_and_upload!(io: StringIO.new(PDF), filename: "analyse-sol.pdf", content_type: "application/pdf")
    chat_copy = @map.all_documents.create!(title: "analyse-sol", origin: "chat", in_library: false, file: blob)
    text = run_import.to_s
    assert_match "Fichiers déjà sur la carte (même fichier), laissés de côté : 1", text
    assert_match "Tâches déjà sur la carte (même titre), laissées de côté : 1", text
    assert chat_copy.reload.in_library, "the chat copy moves into the library"
    assert_equal 1, @map.all_documents.joins(:file_blob).where(active_storage_blobs: { checksum: blob.checksum }).count
  end

  test "a PDF compressed on the map is known by the size it was sent with" do
    lighter = ActiveStorage::Blob.create_and_upload!(io: StringIO.new("%PDF-1.4\n%%EOF"), filename: "analyse-sol.pdf", content_type: "application/pdf")
    compressed = @map.documents.create!(title: "analyse-sol", file: lighter, compression: "compressed", original_byte_size: PDF.bytesize)
    text = run_import.to_s
    assert_match "Fichiers déjà sur la carte (même fichier), laissés de côté : 1", text
    assert_equal [ compressed ], @map.all_documents.joins(:file_blob).where(active_storage_blobs: { filename: "analyse-sol.pdf" }).to_a
  end

  private
    def run_import
      Mcp::RemoteFile.stub_resolver(->(_) { [ "93.184.216.34" ] }) { importer(confirm: true).call }
    end

    def importer(confirm: false)
      client = Imports::MySemisto::Client.new(url: HOST, token: "secret", sleeper: ->(_) { })
      Imports::MySemisto::ProjectImporter.new(map: @map, client:, project_id: 166, confirm:)
    end

    def rec(id, type, title, parent_id: nil, position: nil, **extra)
      { id:, recordable_type: type, title:, status: "active", position:, bucket_id: 166, parent_id:, creator_id: 1,
        created_at: "2025-03-01T10:00:00+01:00" }.merge(extra)
    end

    def file(name, content, id)
      { filename: name, content_type: "application/pdf", byte_size: content.bytesize,
        checksum: OpenSSL::Digest::MD5.base64digest(content), download_url: "#{FILES}/#{id}/#{name}",
        expires_at: 30.minutes.from_now.iso8601, body: content }
    end

    def stub_api
      json = ->(data) { { status: 200, body: data.to_json, headers: { "Content-Type" => "application/json" } } }
      @recordings.each do |type, rows|
        public_rows = rows.map { |row| strip_bodies(row) }
        stub_request(:get, "#{HOST}/recordings").with(query: { type:, project_id: "166", offset: "0" }, headers: { "Authorization" => "Bearer secret" })
          .to_return(json.({ recordings: public_rows }))
        public_rows.each { |row| stub_request(:get, "#{HOST}/recordings/#{row[:id]}").to_return(json.({ recording: row })) }
        rows.flat_map { [ _1[:file], *Array(_1[:attachments]) ].compact }.each do |f|
          stub_request(:get, f[:download_url]).to_return(status: 200, body: f[:body], headers: { "Content-Type" => "application/pdf" })
        end
      end
      stub_request(:get, "#{HOST}/projects/166/people").to_return(json.({ people: @people, access: "invite_only" }))
    end

    def strip_bodies(row)
      row.merge(file: row[:file]&.except(:body), attachments: row[:attachments]&.map { _1.except(:body) }).compact
    end
end

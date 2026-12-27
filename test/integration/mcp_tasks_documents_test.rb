require "test_helper"
require "test_helpers/mcp_test_helper"
require "test_helpers/teams_test_helper"
require "test_helpers/office_pdf_test_helper"

# The user's AI reads and keeps the project's tasks and its library of
# documents, with the user's role on the map.
class McpTasksDocumentsTest < ActionDispatch::IntegrationTest
  include ActionMailer::TestHelper
  include OfficePdfTestHelper
  include ActiveJob::TestHelper

  setup do
    @map = maps(:ahinvaux)
    @owner = personal_token(users(:michael))
    @viewer = personal_token(users(:alice))
    @stranger = personal_token(users(:bob))
  end

  def create_document(file, type, filename: file, **attrs)
    doc = @map.documents.new(uploaded_by: users(:michael), **attrs)
    doc.file.attach(io: file.is_a?(String) ? file_fixture(file).open : file, filename:, content_type: type)
    doc.save!
    doc
  end

  test "list_tasks adds no list by itself, gives Semisto's lists once added, with who can be given a task" do
    data, error = call_tool(@viewer, "list_tasks", { map_id: @map.id })
    refute error
    assert_empty data["lists"]

    TaskList::Defaults.add_missing!(@map)
    data, error = call_tool(@viewer, "list_tasks", { map_id: @map.id })
    refute error
    assert_equal 4, data["lists"].size
    assert data["lists"].all? { _1["default"] }
    assert_equal @map.tasks.count, data["count"]
    assert data["tasks"].any? { _1["semisto_default"] && _1.key?("map_says_done") }
    assert_equal %w[Alice Michael], data["participants"].map { _1["name"] }.sort
    refute data.dig("can", "manage"), "a viewer manages nothing"
    assert data.dig("can", "tick_own_tasks")
    assert_equal({ "tasks" => data["count"] }, AiAction.last.result)

    _, error = call_tool(@stranger, "list_tasks", { map_id: @map.id })
    assert error
  end

  test "an AI pencils in season steps of a team project as forecasts, reads them back and confirms one" do
    team = make_team("Design Labs", admin: users(:michael))
    @map.update!(organization: team, phase: "offer")
    data, error = call_tool(@owner, "create_tasks", { map_id: @map.id, tasks: [
      { title: "Design", due_on: "2027-01-31", season_step: { kind: "design", starts_on: "2026-12-01" } },
      { title: "Plantation", due_on: "2027-02-14", season_step: { kind: "plant", starts_on: "2027-02-01", forecast: false } },
      { title: "Sans fin", season_step: { kind: "plant", starts_on: "2027-02-01" } },
      { title: "Mauvais début", due_on: "2027-02-14", season_step: { kind: "plant", starts_on: "1er février" } }
    ] })
    refute error
    assert_equal 2, data["created"].size
    design, plant = data["created"]
    assert_equal({ "kind" => "design", "starts_on" => "2026-12-01", "ends_on" => "2027-01-31", "forecast" => true }, design["season_step"])
    refute plant.dig("season_step", "forecast")
    assert_equal [ 2, 3 ], data["rejected"].map { _1["index"] }
    assert_equal TaskList::SEASON_KEY, Task.find(design["id"]).task_list.key

    map_data, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_equal "offer", map_data.dig("team_season", "stage")
    season = map_data["season"]
    assert_equal [ [ "design", true ], [ "plant", false ] ], season["steps"].map { _1.values_at("kind", "forecast") }
    assert season["tasks_url"].end_with?("/maps/#{@map.id}/tasks")
    assert season.dig("planting_window", "opens_on")
    project = map_data["team_project"]
    assert_equal [ "offer", "Offre" ], project.values_at("stage", "stage_label")
    assert project.key?("task_lists")

    plain = @map.task_lists.create!(name: "Chantier").tasks.create!(title: "Commander les piquets")
    data, error = call_tool(@owner, "update_tasks", { map_id: @map.id, tasks: [
      { task_id: design["id"], forecast: false, starts_on: "2026-12-08" },
      { task_id: plain.id, forecast: false }
    ] })
    refute error
    assert_equal({ "kind" => "design", "starts_on" => "2026-12-08", "ends_on" => "2027-01-31", "forecast" => false }, data["updated"].sole["season_step"])
    assert_equal 1, data["rejected"].size
  end

  test "list_tasks filters by status, person and tag" do
    TaskList::Defaults.add_missing!(@map)
    task = @map.tasks.first
    task.update!(assignee: users(:alice), tags: [ "Chantier" ], due_on: Date.current - 1)
    data, = call_tool(@viewer, "list_tasks", { map_id: @map.id, assignee: "me" })
    assert_equal [ task.id ], data["tasks"].map { _1["id"] }
    assert data["tasks"].sole["overdue"]
    data, = call_tool(@viewer, "list_tasks", { map_id: @map.id, tag: "chantier" })
    assert_equal [ task.id ], data["tasks"].map { _1["id"] }
    assert_equal({ "Chantier" => 1 }, data["tags"])
    task.update!(completed: true)
    data, = call_tool(@viewer, "list_tasks", { map_id: @map.id, status: "done" })
    assert_equal [ task.id ], data["tasks"].map { _1["id"] }
  end

  test "list_tasks says who is on the project's team, and « nobody » leaves out tasks waiting for an invitee" do
    team = make_team("Design Labs", admin: users(:michael), members: [ users(:bob) ])
    @map.update!(organization: team)
    @map.update_board!(lead_id: users(:bob).id)
    @map.invitations.create!(email_address: "dana@example.org", role: "editor", invited_by: users(:michael))
    TaskList::Defaults.add_missing!(@map)
    waiting = @map.tasks.first
    waiting.update!(invitee_email: "dana@example.org")

    data, = call_tool(@owner, "list_tasks", { map_id: @map.id, assignee: "nobody" })
    refute_includes data["tasks"].map { _1["id"] }, waiting.id
    assert_equal [ "crew", "map", "team", nil ], data["participants"].map { _1["group"] }
    assert data["participants"].first["lead"]
  end

  test "create_tasks writes tasks in a list found or made by name, and e-mails the person given one" do
    TaskList::Defaults.add_missing!(@map)
    first = @map.task_lists.first
    data = nil
    assert_enqueued_emails 1 do
      data, error = call_tool(@owner, "create_tasks", { map_id: @map.id, tasks: [
        { list_id: first.id, title: "Faire un test de sol", due_on: "2026-11-15", assignee_id: users(:alice).id, tags: [ "sol" ] },
        { list_name: "Chantier de mars", title: "Commander les plants", notes: "Chez la pépinière de Semisto." },
        { list_name: "chantier de MARS", title: "Prévoir le paillage" },
        { title: "Sans liste" },
        { list_id: first.id, title: "Mauvaise date", due_on: "15/11/2026" },
        { list_id: first.id, title: "À un inconnu", assignee_id: users(:bob).id }
      ] })
      refute error
    end
    assert_equal 3, data["created"].size
    soil = data["created"].first
    assert_equal [ "Faire un test de sol", "2026-11-15", "Alice", [ "sol" ] ], soil.values_at("title", "due_on").push(soil.dig("assignee", "name"), soil["tags"])
    march = @map.task_lists.find_by!(name: "Chantier de mars")
    assert_equal [ "Commander les plants", "Prévoir le paillage" ], march.tasks.map(&:title)
    assert_equal users(:michael), march.tasks.first.created_by
    assert_equal [ 3, 4, 5 ], data["rejected"].map { _1["index"] }
    assert_match(/list_name/, data["rejected"][0]["error"])
    assert_match(/AAAA-MM-JJ/, data["rejected"][1]["error"])
    assert_match(/participer/, data["rejected"][2]["error"])
    assert_equal({ "created" => 3, "rejected" => 3 }, AiAction.last.result)
  end

  test "writing tasks needs the drafts access, an editor and the owner's plan" do
    TaskList::Defaults.add_missing!(@map)
    line = { list_id: @map.task_lists.first.id, title: "Tailler la haie" }
    text, error = call_tool(@viewer, "create_tasks", { map_id: @map.id, tasks: [ line ] })
    assert error
    assert_match(/éditeurs/, text)

    read_only = personal_token(users(:michael), access: "read")
    text, error = call_tool(read_only, "create_tasks", { map_id: @map.id, tasks: [ line ] })
    assert error
    assert_match(/lecture/, text)

    with_billing do
      text, error = call_tool(@owner, "create_tasks", { map_id: @map.id, tasks: [ line ] })
      assert error
      assert_match(/forfait/, text)
    end
    refute @map.tasks.exists?(title: "Tailler la haie")
  end

  test "the AI gives tasks to someone invited who has not joined yet" do
    @map.invitations.create!(email_address: "dana@example.org", role: "editor", invited_by: users(:michael))
    data, error = call_tool(@owner, "list_tasks", { map_id: @map.id })
    refute error
    assert_includes data["participants"], { "email" => "dana@example.org", "name" => "dana@example.org", "role" => "invited" }

    data = nil
    assert_enqueued_emails 1 do
      data, error = call_tool(@owner, "create_tasks", { map_id: @map.id, tasks: [ { list_name: "Chantier", title: "Relever les arbres", assignee_email: "dana@example.org" } ] })
      refute error
    end
    created = data["created"].sole
    assert_equal({ "email" => "dana@example.org", "invited" => true }, created["assignee"])

    _, error = call_tool(@owner, "update_tasks", { map_id: @map.id, tasks: [ { task_id: created["id"], assignee_id: nil } ] })
    refute error
    refute Task.find(created["id"]).assigned?

    _, error = call_tool(@owner, "update_tasks", { map_id: @map.id, tasks: [ { task_id: created["id"], assignee_email: "stranger@example.org" } ] })
    assert error
  end

  test "update_tasks ticks, moves, dates and gives tasks; a viewer only ticks their own" do
    TaskList::Defaults.add_missing!(@map)
    first, second = @map.task_lists.first(2)
    task, other = first.tasks.first(2)
    data = nil
    assert_enqueued_emails 1 do
      data, error = call_tool(@owner, "update_tasks", { map_id: @map.id, tasks: [
        { task_id: task.id, completed: true, list_id: second.id, due_on: "2026-12-01", assignee_id: users(:alice).id, tags: [ "hiver" ] },
        { task_id: 999_999, completed: true }
      ] })
      refute error
    end
    task.reload
    assert task.done?
    assert_equal users(:michael), task.completed_by
    assert_equal [ second, Date.new(2026, 12, 1), users(:alice), [ "hiver" ] ], [ task.task_list, task.due_on, task.assignee, task.tags ]
    assert_equal second.tasks.last, task
    assert_match(/introuvable/, data["rejected"].sole["error"])

    _, error = call_tool(@owner, "update_tasks", { map_id: @map.id, tasks: [ { task_id: task.id, due_on: nil, assignee_id: nil, completed: false } ] })
    refute error
    task.reload
    assert_nil task.due_on
    assert_nil task.assignee
    refute task.done?

    task.update!(assignee: users(:alice))
    data, error = call_tool(@viewer, "update_tasks", { map_id: @map.id, tasks: [
      { task_id: task.id, completed: true },
      { task_id: task.id, title: "Autre chose" },
      { task_id: other.id, completed: true }
    ] })
    refute error
    assert task.reload.done?
    assert_equal users(:alice), task.completed_by
    assert_equal 2, data["rejected"].size
    refute other.reload.done?
  end

  test "get_map counts the tasks and documents, and says whether the AI may write them" do
    TaskList::Defaults.add_missing!(@map)
    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_equal @map.tasks.count, data.dig("tasks", "pending")
    assert_equal 0, data["documents"]
    assert data.dig("permissions", "write_tasks_documents_photos")
    data, = call_tool(@viewer, "get_map", { map_id: @map.id })
    refute data.dig("permissions", "write_tasks_documents_photos")
  end

  test "list_documents and get_document read the text of a PDF" do
    pdf = create_document("analyse_sol.pdf", "application/pdf", title: "Analyse de sol", tags: [ "Sol" ])
    create_document("drone_dji.jpg", "image/jpeg", title: "Vue du drone")
    data, error = call_tool(@viewer, "list_documents", { map_id: @map.id })
    refute error
    assert_equal [ "Vue du drone", "Analyse de sol" ], data["documents"].map { _1["title"] }
    assert data["documents"].all? { _1["readable"] }
    refute data.dig("can", "add_and_edit")
    data, = call_tool(@viewer, "list_documents", { map_id: @map.id, kind: "pdf" })
    assert_equal [ pdf.id ], data["documents"].map { _1["id"] }
    data, = call_tool(@viewer, "list_documents", { map_id: @map.id, tag: "sol" })
    assert_equal [ pdf.id ], data["documents"].map { _1["id"] }

    data, error = call_tool(@viewer, "get_document", { map_id: @map.id, document_id: pdf.id })
    refute error
    assert_equal [ "text", 1 ], data.values_at("format", "pages")
    assert_match(/pH eau : 6\.4/, data["text"])
    assert_nil data["next_offset"]
    assert_equal({ "document_id" => pdf.id, "format" => "text" }, AiAction.last.result)

    _, error = call_tool(@stranger, "get_document", { map_id: @map.id, document_id: pdf.id })
    assert error
  end

  test "list_documents gives the first words of a Markdown page" do
    MapDocument.build_markdown(map: @map, title: "Journal", content: "# Journal\n\n- Les **pommiers** ont fleuri.", by: users(:michael)).save!
    data, error = call_tool(@viewer, "list_documents", { map_id: @map.id })
    refute error
    assert_equal "Les pommiers ont fleuri.", data["documents"].find { _1["title"] == "Journal" }["excerpt"]
    assert_equal "Michael", data["documents"].find { _1["title"] == "Journal" }["text_edited_by"]
  end

  test "get_document gives an image to look at, pages long texts, and says why a file cannot be read" do
    photo = create_document("drone_dji.jpg", "image/jpeg")
    body = mcp_request(@viewer, "tools/call", { name: "get_document", arguments: { map_id: @map.id, document_id: photo.id } })
    image = body.dig("result", "content").find { _1["type"] == "image" }
    assert_equal "image/jpeg", image["mimeType"]
    assert_equal "image", body.dig("result", "structuredContent", "format")

    long = create_document(StringIO.new("é" * (Mcp::Tools::GetDocument::MAX_CHARS + 10)), "text/plain", filename: "long.txt")
    data, = call_tool(@viewer, "get_document", { map_id: @map.id, document_id: long.id })
    assert_equal Mcp::Tools::GetDocument::MAX_CHARS, data["text"].size
    assert_equal Mcp::Tools::GetDocument::MAX_CHARS, data["next_offset"]
    data, = call_tool(@viewer, "get_document", { map_id: @map.id, document_id: long.id, offset: data["next_offset"] })
    assert_equal "é" * 10, data["text"]

    latin1 = create_document(StringIO.new("espèce;quantité\n".encode("Windows-1252")), "text/csv", filename: "plants.csv")
    data, = call_tool(@viewer, "get_document", { map_id: @map.id, document_id: latin1.id })
    assert_equal "espèce;quantité\n", data["text"]

    sheet = create_document(StringIO.new("PK"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", filename: "budget.xlsx")
    data, error = call_tool(@viewer, "get_document", { map_id: @map.id, document_id: sheet.id })
    refute error
    assert_equal "unreadable", data["format"]
    assert_match(/bibliothèque/, data["reason"])
    refute data.key?("text")
  end

  test "get_document reads a Word file" do
    buffer = Zip::OutputStream.write_buffer do |zip|
      zip.put_next_entry("word/document.xml")
      zip.write(<<~XML)
        <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
          <w:p><w:r><w:t>Compte rendu de visite</w:t></w:r></w:p>
          <w:p><w:r><w:t>Le sol est </w:t></w:r><w:r><w:t>argileux.</w:t></w:r></w:p>
        </w:body></w:document>
      XML
    end
    buffer.rewind
    doc = create_document(buffer, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", filename: "visite.docx")
    data, = call_tool(@viewer, "get_document", { map_id: @map.id, document_id: doc.id })
    assert_equal "Compte rendu de visite\nLe sol est argileux.", data["text"]
  end

  test "convert_document_to_pdf makes a PDF of a .docx, which get_document then points to" do
    with_fake_libreoffice do
      source = attach_docx(@map)
      data, error = call_tool(@owner, "list_documents", { map_id: @map.id })
      refute error
      assert data["documents"].find { _1["id"] == source.id }["convertible_to_pdf"]

      _, error = call_tool(@viewer, "convert_document_to_pdf", { map_id: @map.id, document_id: source.id })
      assert error, "a viewer converts nothing"
      data, error = call_tool(@owner, "convert_document_to_pdf", { map_id: @map.id, document_id: source.id })
      refute error
      assert_equal [ "converting", "pending" ], data.values_at("status", "pdf_conversion")
      perform_enqueued_jobs(only: ConvertMapDocumentToPdfJob)

      data, = call_tool(@owner, "get_document", { map_id: @map.id, document_id: source.id })
      copy = @map.documents.find(data["pdf_document_id"])
      assert_equal source.id, copy.converted_from_id
      data, = call_tool(@owner, "get_document", { map_id: @map.id, document_id: copy.id })
      assert_equal source.id, data["converted_from_id"]

      text, error = call_tool(@owner, "convert_document_to_pdf", { map_id: @map.id, document_id: copy.id })
      assert error
      assert_match(/docx/, text)
    end
  end

  test "add_document files the AI's own document, and update_document renames and retags one" do
    data, error = call_tool(@owner, "add_document", {
      map_id: @map.id, title: "Compte rendu de la visite du 11 octobre", content: "# Visite\n\nLe sol est frais.",
      description: "Ce que nous avons vu sur le terrain.", tags: [ "Visites" ]
    })
    refute error
    doc = @map.documents.find(data["id"])
    assert_equal [ "compte-rendu-de-la-visite-du-11-octobre.md", "text/markdown" ], [ doc.file.filename.to_s, doc.file.content_type ]
    assert_equal "# Visite\n\nLe sol est frais.", doc.file.download
    assert_equal [ users(:michael), "library", [ "Visites" ] ], [ doc.uploaded_by, doc.origin, doc.tags ]
    assert_equal 27, AiAction.last.arguments["content_chars"], "the content is not copied into the journal"

    data, error = call_tool(@owner, "update_document", { map_id: @map.id, document_id: doc.id, title: "Visite d'octobre", description: nil, tags: [ "Visites", "2026" ] })
    refute error
    doc.reload
    assert_equal [ "Visite d'octobre", nil, [ "Visites", "2026" ] ], [ doc.title, doc.description, doc.tags ]
    assert_equal "# Visite\n\nLe sol est frais.", doc.file.download, "the file never changes"

    text, error = call_tool(@viewer, "add_document", { map_id: @map.id, title: "Note", content: "Bonjour" })
    assert error
    assert_match(/éditeurs/, text)
    _, error = call_tool(@viewer, "update_document", { map_id: @map.id, document_id: doc.id, title: "Autre" })
    assert error
  end

  test "rename_document_tag renames a tag on every document of the library, for editors only" do
    ids = 2.times.map { |i| call_tool(@owner, "add_document", { map_id: @map.id, title: "Analyse #{i}", content: "x", tags: [ i.zero? ? "analyse" : "Analyse", "pré-projet" ] }).first["id"] }
    _, error = call_tool(@viewer, "rename_document_tag", { map_id: @map.id, from: "analyse", to: "Analyses de sol" })
    assert error

    data, error = call_tool(@owner, "rename_document_tag", { map_id: @map.id, from: "analyse", to: "Analyses de sol" })
    refute error
    assert_equal 2, data["renamed"]
    assert_equal({ "Analyses de sol" => 2, "pré-projet" => 2 }, data["tags"])
    assert_equal [ [ "Analyses de sol", "pré-projet" ] ] * 2, @map.documents.where(id: ids).order(:id).map(&:tags)
    assert_equal({ "renamed" => 2 }, AiAction.last.result)

    text, error = call_tool(@owner, "rename_document_tag", { map_id: @map.id, from: "pré-projet", to: "x" * 41 })
    assert error, text
  end

  test "update_document rewrites the text of a Markdown document, never of another file" do
    data, error = call_tool(@owner, "add_document", { map_id: @map.id, title: "Journal", content: "# Journal\n\n- Gelée" })
    refute error
    doc = @map.documents.find(data["id"])
    _, error = call_tool(@owner, "update_document", { map_id: @map.id, document_id: doc.id, content: "# Journal\n\n- Gelée\n- Floraison du cornouiller" })
    refute error
    doc.reload
    assert_equal "# Journal\n\n- Gelée\n- Floraison du cornouiller", doc.markdown_content
    assert_equal [ "journal.md", users(:michael) ], [ doc.file.filename.to_s, doc.content_edited_by ]
    assert_equal 45, AiAction.last.arguments["content_chars"], "the text is not copied into the journal"

    data, = call_tool(@owner, "add_document", { map_id: @map.id, title: "Relevé", content: "a,b", format: "csv" })
    text, error = call_tool(@owner, "update_document", { map_id: @map.id, document_id: data["id"], content: "c,d" })
    assert error
    assert_match(/Markdown/, text)
    assert_equal "a,b", @map.documents.find(data["id"]).file.download
  end

  test "list_maps and get_map tell the team project's column and the team's section of it" do
    team = make_team("Design Labs", admin: users(:michael))
    @map.update!(organization: team)
    team.board_sections.create!(phase: "design", name: "Pré-design")
    detail = team.board_sections.create!(phase: "design", name: "Design détaillé")
    @map.update_board!(section_id: detail.id)

    data, error = call_tool(@owner, "list_maps", {})
    refute error
    listed = data["maps"].find { _1["id"] == @map.id }
    assert_equal({ "stage" => "design", "section" => "Design détaillé", "on_hold" => false, "closed" => false }, listed["team_board"])

    map_data, = call_tool(@owner, "get_map", { map_id: @map.id })
    season = map_data["team_season"]
    assert_equal [ "Design détaillé", [ "Pré-design", "Design détaillé" ], false ], season.values_at("section", "stage_sections", "on_hold")
  end

  test "list_interventions gives the half-days on the land, with their gestures and report" do
    intervention = @map.interventions.create!(title: "Taille des fruitiers", started_by: users(:michael), started_at: 2.hours.ago, person_ids: [ users(:michael).id ])
    intervention.close!(by: users(:michael), notes: "Tous les pommiers taillés.")
    data, error = call_tool(@viewer, "list_interventions", { map_id: @map.id })
    refute error
    assert_equal 1, data["count"]
    first = data["interventions"].sole
    assert_equal "Taille des fruitiers", first["title"]
    assert_equal [ "Michael" ], first["people"]
    assert_equal intervention.map_document_id, first.dig("report", "document_id")
    assert first["gestures"].key?("tasks_done")
  end
end

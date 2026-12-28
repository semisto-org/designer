require "test_helper"
require_relative "../../test_helpers/teams_test_helper"

class Teams::BoardTest < ActiveSupport::TestCase
  TODAY = Date.new(2026, 10, 12)

  setup do
    @team = make_team("Design Labs", admin: users(:michael), members: [ users(:bob) ])
    @map = maps(:ahinvaux)
    @map.update!(organization: @team)
    @form = RequestForm.create!(owner: @team)
  end

  def board(today = TODAY) = Teams::Board.new(@team, users(:michael), today:).as_json

  test "a team map is a project in design, with its lead, crew and next step" do
    @map.update_board!(lead_id: users(:bob).id, crew_ids: [ users(:michael).id ], promised_on: "2026-11-20", promised_what: "Le plan")
    list = @map.task_lists.create!(name: "Suivi")
    list.tasks.create!(title: "Relevé de terrain", due_on: TODAY + 3, assignee: users(:bob))
    list.tasks.create!(title: "Commander", due_on: TODAY - 2)

    project = board[:projects].sole
    assert_equal [ @map.id, "design", "Le plan", "2026-11-20" ], project.values_at(:id, :phase, :promisedWhat, :promisedOn)
    assert_equal users(:bob).id, project[:lead][:id]
    assert_equal [ users(:michael).id ], project[:crew].map { _1[:id] }
    assert_equal "Commander", project[:nextStep][:title]
    assert_equal 1, project[:overdueTasks]
  end

  test "each project says what is left to invoice its client, before VAT" do
    assert_nil board[:projects].sole[:leftToInvoiceCents]
    @map.update!(budget_overrides: { "services" => 300_000, "plants" => 50_000 })
    @map.project_invoices.create!(number: "F1", issued_on: TODAY, services_cents: 100_000)
    assert_equal 250_000, board[:projects].sole[:leftToInvoiceCents]
    @map.project_invoices.create!(number: "F2", issued_on: TODAY, services_cents: 200_000, plants_cents: 50_000)
    assert_nil board[:projects].sole[:leftToInvoiceCents]
  end

  test "open requests come first, the oldest at the top" do
    travel_to(TODAY - 9) { @form.project_requests.create!(name: "Ancienne", email: "a@example.org") }
    @form.project_requests.create!(name: "Récente", email: "r@example.org", created_at: TODAY.to_time)
    @form.project_requests.create!(name: "Refusée", email: "x@example.org", status: "declined")
    assert_equal [ "Ancienne", "Récente" ], board[:requests].map { _1[:name] }
  end

  test "each request says how many messages the team wrote on it" do
    request = @form.project_requests.create!(name: "Marie", email: "m@example.org")
    request.messages.create!(author: users(:michael), body: "Appelée", created_at: TODAY.to_time)
    request.messages.create!(body: "Notes")
    assert_equal 2, board[:requests].sole[:messages]
    assert_not_nil board[:requests].sole[:lastMessageAt]
  end

  test "the season: its window and its steps" do
    list = @map.task_lists.create!(name: "Saison")
    list.tasks.create!(title: "Plantation", step_kind: "plant", starts_on: Date.new(2026, 12, 1), due_on: Date.new(2027, 1, 15))
    # Years ahead: the frieze scrolls to it.
    list.tasks.create!(title: "Phase 3", step_kind: "site", starts_on: Date.new(2028, 1, 1), due_on: Date.new(2028, 1, 8))
    # Over before this month: left out.
    list.tasks.create!(title: "Passée", step_kind: "design", starts_on: Date.new(2026, 8, 1), due_on: Date.new(2026, 9, 20))
    data = board
    assert_equal({ opensOn: "2026-11-01", closesOn: "2027-02-28", inSeason: false, weeks: 3 }, data[:season])
    assert_equal [ "Plantation", "Phase 3" ], data[:steps].map { _1[:title] }
    assert board(Date.new(2027, 2, 1))[:season][:inSeason]
  end

  test "who carries what: the projects each member manages or works on" do
    @map.update_board!(lead_id: users(:bob).id)
    other = Map.create!(name: "Haie", owner: users(:michael), region: regions(:wallonia), center: "SRID=4326;POINT(4.9 50.3)", organization: @team)
    other.update_board!(lead_id: users(:michael).id, crew_ids: [ users(:bob).id ])
    list = @map.task_lists.create!(name: "Suivi")
    list.tasks.create!(title: "Relancer", due_on: TODAY - 1, assignee: users(:bob))
    list.tasks.create!(title: "Plus tard", due_on: TODAY + 60, assignee: users(:bob))
    bob = board[:people].find { _1[:id] == users(:bob).id }
    assert_equal [ [ @map.id, other.id ].sort, 1, 1 ], [ bob[:projects].sort, bob[:tasksSoon], bob[:overdue] ]
  end

  test "projects in co-management, completed or closed do not weigh on anyone" do
    @map.update_board!(lead_id: users(:bob).id, phase: "co_management")
    assert_empty board[:people].find { _1[:id] == users(:bob).id }[:projects]
    @map.update_board!(phase: "completed")
    assert_empty board[:people].find { _1[:id] == users(:bob).id }[:projects]
  end

  test "projects on hold are set apart and no longer count" do
    @map.update_board!(lead_id: users(:bob).id, on_hold: true)
    bob = board[:people].find { _1[:id] == users(:bob).id }
    assert_equal [ [], [ @map.id ] ], bob.values_at(:projects, :dormant)
  end

  test "the team's own places leave the timeline, the season and the load, and are listed apart" do
    nursery = Map.create!(name: "Pépinière", owner: users(:michael), region: regions(:wallonia), center: "SRID=4326;POINT(4.9 50.3)", organization: @team)
    nursery.update_board!(lead_id: users(:bob).id, own_place: true)
    list = nursery.task_lists.create!(name: "Saison")
    list.tasks.create!(title: "Repiquage", step_kind: "plant", starts_on: Date.new(2026, 11, 2), due_on: Date.new(2026, 11, 20))

    data = board
    assert_equal [ @map.id ], data[:projects].map { _1[:id] }
    assert_equal [ [ nursery.id, true ] ], data[:places].map { _1.values_at(:id, :ownPlace) }
    assert_empty data[:steps]
    assert_empty data[:people].find { _1[:id] == users(:bob).id }[:projects]
  end
end

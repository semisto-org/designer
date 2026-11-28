require "test_helper"

class MapActivityChannelTest < ActionCable::Channel::TestCase
  test "people who can open the map subscribe, others are rejected" do
    map = maps(:ahinvaux)
    stub_connection current_user: users(:alice)
    subscribe map_id: map.id
    assert subscription.confirmed?
    assert_has_stream_for map

    stub_connection current_user: users(:bob)
    subscribe map_id: map.id
    assert subscription.rejected?
  end

  test "a new photo album and its removal are announced" do
    map = maps(:ahinvaux)
    stream = MapActivityChannel.broadcasting_for(map)

    album = map.photo_albums.create!(name: "Verger")
    assert_equal({ "scope" => "photos", "type" => "photo_album", "action" => "create", "id" => album.id, "actorId" => nil }, JSON.parse(broadcasts(stream).last))

    album.destroy!
    assert_equal "destroy", JSON.parse(broadcasts(stream).last)["action"]
  end

  test "a task and its list are announced on the tasks shelf" do
    map = maps(:ahinvaux)
    stream = MapActivityChannel.broadcasting_for(map)
    list = map.task_lists.create!(name: "Eau")
    assert_equal [ "tasks", "task_list", "create" ], JSON.parse(broadcasts(stream).last).values_at("scope", "type", "action")

    task = list.tasks.create!(title: "Creuser la mare")
    assert_equal [ "tasks", "task", task.id ], JSON.parse(broadcasts(stream).last).values_at("scope", "type", "id")
  end

  test "the project sheet is announced when it changes, from wherever" do
    map = maps(:ahinvaux)
    stream = MapActivityChannel.broadcasting_for(map)
    ProjectSheet.save!(map, ProjectSheet.parse({ "who" => { "profile" => "individual" } }, strict: false))
    assert_equal [ "project", "project_sheet", map.id ], JSON.parse(broadcasts(stream).last).values_at("scope", "type", "id")

    assert_no_difference -> { broadcasts(stream).size } do
      map.update!(name: "Autre nom")
    end
  end

  test "an implementation phase is announced on its shelf" do
    map = maps(:ahinvaux)
    stream = MapActivityChannel.broadcasting_for(map)
    phase = map.implementation_phases.create!(name: "Hiver", starts_on: "2026-11-01", ends_on: "2027-03-31")
    assert_includes broadcasts(stream).map { JSON.parse(_1).values_at("scope", "type", "id") }, [ "implementation", "implementation_phase", phase.id ]
  end

  test "time, expenses and the budget are announced on the time shelf" do
    map = maps(:ahinvaux)
    stream = MapActivityChannel.broadcasting_for(map)
    expense = map.project_expenses.create!(spent_on: Date.current, label: "Paillage", category: ProjectExpense::CATEGORIES.first,
      paid_by: ProjectExpense::PAYERS.first, amount_cents: 1_200, vat_rate: ProjectExpense::VAT_RATES.first)
    assert_equal [ "time", "project_expense", expense.id ], JSON.parse(broadcasts(stream).last).values_at("scope", "type", "id")

    map.update!(time_shared_with_client: !map.time_shared_with_client)
    assert_equal [ "time", "map", map.id ], JSON.parse(broadcasts(stream).last).values_at("scope", "type", "id")
  end

  test "a saved financial plan is announced on the finances shelf" do
    map = maps(:ahinvaux)
    stream = MapActivityChannel.broadcasting_for(map)
    plan = FinancialPlan.build_for(map)
    plan.save!
    assert_equal [ "finances", "financial_plan", plan.id ], JSON.parse(broadcasts(stream).last).values_at("scope", "type", "id")
  end
end

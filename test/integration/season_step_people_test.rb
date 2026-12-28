require "test_helper"
require_relative "../test_helpers/mcp_test_helper"
require_relative "../test_helpers/teams_test_helper"

# « Qui travaille dessus » of a season step, on the pages and through the
# person's AI: for the map's team only.
class SeasonStepPeopleTest < ActionDispatch::IntegrationTest
  include McpTestHelper

  setup do
    @bob = users(:bob)
    @team = make_team("Semisto", admin: users(:michael), members: [ @bob ])
    @map = maps(:ahinvaux)
    @map.update!(organization: @team, phase: "design")
    @dates = { starts_on: Date.current.iso8601, due_on: (Date.current + 27).iso8601 }
  end

  def step_params(**more) = { step: { step_kind: "design", **@dates, **more } }

  test "a member plans people on a step, from the map and from the board" do
    sign_in_as @bob
    post map_season_steps_path(@map), params: step_params(people: [ { user_id: @bob.id, minutes: 600 } ]), as: :json
    assert_response :created
    task = Task.find(response.parsed_body.dig("step", "id"))
    assert_equal({ @bob.id => 600 }, task.people.to_h { [ _1.user_id, _1.minutes ] })
    refute_includes response.body, "people", "the answer is what every reader of the map gets"

    get staffing_map_season_steps_path(@map, step_id: task.id, **@dates), as: :json
    line = response.parsed_body["people"].find { _1["id"] == @bob.id }
    assert_equal [ 600, nil ], line.values_at("minutes", "freeMinutes")

    michael = users(:michael)
    patch team_board_step_path(@team, task), params: { step: { people: [ { user_id: michael.id, minutes: 300 } ] } }, as: :json
    assert_response :success
    assert_equal [ michael.id ], task.reload.people.pluck(:user_id)

    patch team_board_step_path(@team, task), params: { step: { title: "Pré-design" } }, as: :json
    assert_equal 1, task.reload.people.count, "people stay when none are sent"
    patch team_board_step_path(@team, task), params: { step: { people: [] } }, as: :json
    assert_empty task.reload.people
  end

  test "someone who is not in the team is refused, and nothing is saved" do
    sign_in_as @bob
    assert_no_difference -> { Task.count } do
      post map_season_steps_path(@map), params: step_params(people: [ { user_id: users(:alice).id, minutes: 600 } ]), as: :json
    end
    assert_response :unprocessable_entity
  end

  test "an editor from outside the team neither reads nor plans people" do
    alice = users(:alice)
    @map.memberships.find_or_initialize_by(user: alice).update!(role: "editor")
    sign_in_as alice
    get staffing_map_season_steps_path(@map, **@dates), as: :json
    assert_equal({ "available" => false }, response.parsed_body)
    post map_season_steps_path(@map), params: step_params(people: [ { user_id: @bob.id, minutes: 600 } ]), as: :json
    assert_response :created
    assert_empty SeasonStepPerson.all
  end

  test "each member says their weekly hours, an admin may do it for them" do
    mine, other = @team.membership_for(@bob), @team.membership_for(users(:michael))
    sign_in_as @bob
    patch hours_team_membership_path(@team, mine), params: { weekly_minutes: 1_440 }, as: :json
    assert_response :no_content
    assert_equal 1_440, mine.reload.weekly_minutes
    patch hours_team_membership_path(@team, other), params: { weekly_minutes: 60 }, as: :json
    assert_response :forbidden
    patch hours_team_membership_path(@team, mine), params: { weekly_minutes: 100_000 }, as: :json
    assert_response :unprocessable_entity

    sign_in_as users(:michael)
    patch hours_team_membership_path(@team, mine), params: { weekly_minutes: nil }, as: :json
    assert_nil mine.reload.weekly_minutes
  end

  test "the AI reads who has room, plans someone and changes it" do
    token = personal_token(@bob)
    @team.membership_for(@bob).update!(weekly_minutes: 1_200)
    data, error = call_tool(token, "create_tasks", { map_id: @map.id, tasks: [
      { title: "Design", due_on: @dates[:due_on], season_step: { kind: "design", starts_on: @dates[:starts_on], forecast: false, people: [ { user_id: @bob.id, hours: 40 } ] } }
    ] })
    refute error, data
    task = data["created"].sole
    assert_equal [ @bob.id, 40.0 ], task.dig("season_step", "people").sole.values_at("user_id", "hours")

    data, error = call_tool(token, "get_team_workload", { team_id: @team.id })
    refute error, data
    person = data["people"].find { _1["user_id"] == @bob.id }
    assert_equal [ 20.0, 40.0 ], [ person["weekly_hours"], person["steps"].sole["left_hours"] ]
    assert_operator Date.iso8601(person["free_on"]), :>, Date.current
    assert_equal 6, person["months"].size

    _, error = call_tool(token, "update_tasks", { map_id: @map.id, tasks: [ { task_id: task["id"], people: [ { user_id: users(:alice).id, hours: 5 } ] } ] })
    assert error
    data, error = call_tool(token, "update_tasks", { map_id: @map.id, tasks: [ { task_id: task["id"], people: [] } ] })
    refute error, data
    assert_empty SeasonStepPerson.all
  end

  test "a viewer's AI reads neither the people nor the team's load" do
    task = SeasonSteps.create!(@map, { step_kind: "design", **@dates }, by: users(:michael))
    SeasonSteps::Staffing.assign!(task, [ { user_id: @bob.id, minutes: 600 } ])
    token = personal_token(users(:alice))
    data, = call_tool(token, "list_tasks", { map_id: @map.id })
    refute data["tasks"].sole["season_step"].key?("people")
    _, error = call_tool(token, "get_team_workload", { team_id: @team.id })
    assert error
  end
end

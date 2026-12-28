require "test_helper"
require_relative "../../test_helpers/teams_test_helper"

# The team's « Types de travail »: admins add, rename, archive; members read.
class Teams::WorkTypesControllerTest < ActionDispatch::IntegrationTest
  setup do
    @team = make_team("Semisto", admin: users(:michael), members: [ users(:bob) ])
  end

  test "an admin adds, renames, archives and offers again a type, never deleting it" do
    sign_in_as users(:michael)
    post team_work_types_path(@team), params: { work_type: { name: "Animation" } }, as: :json
    assert_response :created
    type = @team.work_types.sole
    assert_equal [ "Animation" ], response.parsed_body["workTypes"].map { _1["name"] }

    patch team_work_type_path(@team, type), params: { work_type: { name: "Animation nature" } }, as: :json
    assert_response :success
    assert_equal "Animation nature", type.reload.name

    patch team_work_type_path(@team, type), params: { work_type: { archived: true } }, as: :json
    assert type.reload.archived?
    patch team_work_type_path(@team, type), params: { work_type: { archived: false } }, as: :json
    assert_not type.reload.archived?

    post team_work_types_path(@team), params: { work_type: { name: "Réunion" } }, as: :json
    assert_response :unprocessable_entity
    assert_match "types de base", response.parsed_body["message"]
  end

  test "a member reads the types on the team page but cannot add one" do
    @team.work_types.create!(name: "Animation")
    @team.work_types.create!(name: "Ancien", archived_at: Time.current)
    sign_in_as users(:bob)
    get team_path(@team), headers: inertia_headers
    work_types = response.parsed_body.dig("props", "workTypes")
    assert_equal 8, work_types["base"].size
    assert_equal [ "Animation" ], work_types["team"].map { _1["name"] }, "archived types only for admins"

    assert_no_difference -> { WorkType.count } do
      post team_work_types_path(@team), params: { work_type: { name: "Accueil" } }, as: :json
    end
    assert_response :see_other
  end
end

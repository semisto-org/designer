require "test_helper"
require_relative "../../test_helpers/teams_test_helper"

# The team's « Stagiaires » page: the pool, the states, welcoming an intern
# on a project, the invitations, the page's settings and its opportunities.
class Teams::InternsControllerTest < ActionDispatch::IntegrationTest
  include ActionMailer::TestHelper

  setup do
    @team = make_team("Design Labs", admin: users(:michael), members: [ users(:bob) ])
    @team.update!(internships_open: true)
    @map = maps(:ahinvaux)
    @map.update!(organization: @team)
    @candidacy = @team.internship_candidacies.create!(user: users(:alice), city: "Namur", latitude: 50.4669, longitude: 4.8675)
  end

  test "a member reads the pool, with the nearest place of the team" do
    sign_in_as users(:bob)
    get team_interns_path(@team), headers: inertia_headers
    assert_equal "teams/interns", response.parsed_body["component"]
    props = response.parsed_body["props"]
    intern = props["candidacies"].sole
    assert_equal [ "Alice", "Namur", "interested" ], intern.values_at("name", "city", "status")
    assert_equal @map.id, intern.dig("nearest", "mapId")
    assert_operator intern.dig("nearest", "km"), :<, 30
    assert_not props.dig("team", "admin")
  end

  test "someone outside the team gets 404" do
    sign_in_as users(:alice)
    get team_interns_path(@team)
    assert_response :not_found
  end

  test "a member moves someone along and keeps a note" do
    sign_in_as users(:bob)
    patch team_intern_path(@team, @candidacy), params: { candidacy: { status: "contacted", team_note: "Appelée le 2/12" } }
    assert_equal [ "contacted", "Appelée le 2/12" ], @candidacy.reload.values_at(:status, :team_note)
  end

  test "welcoming on a project opens that map only, with a first visit of the land" do
    sign_in_as users(:bob)
    post team_intern_placements_path(@team, @candidacy), params: { map_id: @map.id }
    assert_redirected_to team_interns_path(@team)
    assert_equal "editor", @map.role_for(users(:alice))
    assert_not @team.member?(users(:alice))
    assert_equal "interning", @candidacy.reload.status
    task = @map.tasks.order(:id).last
    assert_equal I18n.t("internships.team.visit_task", name: "Alice"), task.title
    assert_equal users(:bob), task.assignee

    get team_board_path(@team), headers: inertia_headers
    project = response.parsed_body["props"]["projects"].find { _1["id"] == @map.id } ||
              response.parsed_body["props"]["places"].find { _1["id"] == @map.id }
    assert_equal [ "Alice" ], project["interns"].map { _1["name"] }

    delete team_intern_placement_path(@team, @candidacy, @candidacy.placements.sole)
    assert_equal "viewer", @map.reload.role_for(users(:alice))
  end

  test "a candidacy without an account cannot be welcomed yet" do
    waiting = @team.internship_candidacies.create!(email: "ancien@example.org", city: "Ciney", source: "my_semisto")
    sign_in_as users(:bob)
    post team_intern_placements_path(@team, waiting), params: { map_id: @map.id }
    assert_equal I18n.t("internships.team.errors.no_account"), flash[:alert]
    assert_equal 0, waiting.placements.count
  end

  test "a member invites former students by e-mail" do
    sign_in_as users(:bob)
    assert_enqueued_emails 2 do
      post team_internship_invitations_path(@team), params: { invitation: { emails: "a@example.org, b@example.org", note: "On plante en mars !" } }
    end
    assert_equal %w[a@example.org b@example.org], @team.internship_invitations.order(:email).pluck(:email)
  end

  test "invitations need the page online" do
    @team.update!(internships_open: false)
    sign_in_as users(:bob)
    post team_internship_invitations_path(@team), params: { invitation: { emails: "a@example.org" } }
    assert_equal 0, @team.internship_invitations.count
  end

  test "only an admin sets the page and its opportunities" do
    sign_in_as users(:bob)
    patch team_internship_page_path(@team), params: { page: { intro: "Bonjour" } }
    assert_nil @team.reload.internships_intro
    post team_internship_opportunities_path(@team), params: { opportunity: { title: "Chantier" } }
    assert_equal 0, @team.internship_opportunities.count

    sign_in_as users(:michael)
    patch team_internship_page_path(@team), params: { page: { intro: "Bonjour", open: "false" } }
    assert_equal [ "Bonjour", false ], @team.reload.values_at(:internships_intro, :internships_open)
    post team_internship_opportunities_path(@team), params: { opportunity: { title: "Chantier", period: "Mars", map_id: @map.id } }
    opportunity = @team.internship_opportunities.sole
    assert_equal @map, opportunity.map

    @candidacy.update!(opportunity_ids: [ opportunity.id ])
    delete team_internship_opportunity_path(@team, opportunity)
    assert_equal [], @candidacy.reload.opportunity_ids
  end

  test "an opportunity cannot point at another team's map" do
    other = Map.create!(name: "Ailleurs", owner: users(:alice))
    sign_in_as users(:michael)
    post team_internship_opportunities_path(@team), params: { opportunity: { title: "Chantier", map_id: other.id } }
    assert_equal 0, @team.internship_opportunities.count
  end
end

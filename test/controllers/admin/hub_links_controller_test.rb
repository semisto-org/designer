require "test_helper"
require_relative "../../test_helpers/teams_test_helper"

class Admin::HubLinksControllerTest < ActionDispatch::IntegrationTest
  setup do
    @staff = User.create!(email_address: "staff@example.org", name: "Staff", admin: true)
    @team = make_team("Semisto", admin: users(:michael))
  end

  test "only Semisto's staff links a team; the key shows once" do
    sign_in_as users(:michael)
    post admin_team_hub_link_path(@team)
    assert_response :not_found

    sign_in_as @staff
    post admin_team_hub_link_path(@team)
    assert_response :created
    assert_equal @team, HubLink.authenticate(json["key"]).organization
    refute_includes HubLink.last.attributes.values.map(&:to_s), json["key"]
    assert_equal "hub_linked", AdminEvent.last.action
    get admin_teams_path, headers: inertia_headers
    assert response.parsed_body["props"]["teams"].sole["hubLink"]

    delete admin_team_hub_link_path(@team)
    assert_nil @team.reload.hub_link
    assert_equal "hub_unlinked", AdminEvent.last.action
  end
end

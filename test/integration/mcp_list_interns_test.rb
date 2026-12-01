require "test_helper"
require_relative "../test_helpers/mcp_test_helper"
require_relative "../test_helpers/teams_test_helper"

class McpListInternsTest < ActionDispatch::IntegrationTest
  include McpTestHelper

  setup do
    @team = make_team("Design Labs", admin: users(:michael), members: [ users(:bob) ])
    @map = maps(:ahinvaux)
    @map.update!(organization: @team)
    @candidacy = @team.internship_candidacies.create!(user: users(:alice), city: "Namur", latitude: 50.4669, longitude: 4.8675, availability: "Les samedis")
  end

  test "a member reads the pool, nearest place first, without e-mails" do
    data, error = call_tool(personal_token(users(:bob)), "list_interns", team_id: @team.id)
    assert_not error, data
    intern = data["interns"].sole
    assert_equal [ "Alice", "Namur", "interested", "Les samedis" ], intern.values_at("name", "city", "status", "availability")
    assert_equal @map.id, intern.dig("nearest_place", "map_id")
    assert_match %r{/internships/#{@team.slug}\z}, data.dig("page", "public_url")
    assert_not_includes data.to_json, users(:alice).email_address
  end

  test "someone outside the team reads nothing" do
    _, error = call_tool(personal_token(users(:alice)), "list_interns", team_id: @team.id)
    assert error
  end
end

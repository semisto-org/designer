require "test_helper"
require_relative "../test_helpers/teams_test_helper"

class InternshipCandidacyTest < ActiveSupport::TestCase
  setup do
    @team = make_team("Design Labs", admin: users(:michael))
  end

  test "a new account takes the candidacies waiting for its address" do
    waiting = @team.internship_candidacies.create!(email: "Ancien@Example.org", city: "Ciney", source: "my_semisto")
    user = User.create!(email_address: "ancien@example.org", name: "Ancien")
    assert_equal user, waiting.reload.user
  end

  test "a member of the team is not a candidate" do
    candidacy = @team.internship_candidacies.new(user: users(:michael), city: "Yvoir")
    assert_not candidacy.valid?
  end

  test "opportunities must be the team's" do
    other = make_team("Autre", admin: users(:alice)).internship_opportunities.create!(title: "Ailleurs")
    candidacy = @team.internship_candidacies.new(user: users(:bob), city: "Yvoir", opportunity_ids: [ other.id ])
    assert_not candidacy.valid?
  end

  test "distances are rounded to 5 km for strangers" do
    assert_equal 15, Internships::Distance.rounded_km([ 4.8675, 50.4669 ], [ 4.9075, 50.341 ])
    assert_equal 5, Internships::Distance.rounded_km([ 4.9, 50.34 ], [ 4.9075, 50.341 ])
  end
end

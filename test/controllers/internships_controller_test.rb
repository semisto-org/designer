require "test_helper"
require_relative "../test_helpers/teams_test_helper"
require_relative "../test_helpers/billing_test_helper"

# A team's public internship page (/internships/:slug): reading without an
# account, marking one's interest, changing it, withdrawing it.
class InternshipsControllerTest < ActionDispatch::IntegrationTest
  include BillingTestHelper
  include ActionMailer::TestHelper

  setup do
    @team = make_team("Design Labs", admin: users(:michael), members: [ users(:bob) ])
    @team.update!(internships_open: true, internships_intro: "Venez planter avec nous.")
    @map = maps(:ahinvaux)
    @map.update!(organization: @team)
    @opportunity = @team.internship_opportunities.create!(title: "Plantation d'hiver", period: "Novembre à mars", map: @map)
  end

  test "anyone reads the page; the place shows its region, never the map's name" do
    get internship_page_path(@team.slug), headers: inertia_headers
    assert_equal "internships/show", response.parsed_body["component"]
    props = response.parsed_body["props"]
    assert props["live"]
    assert_not props["signedIn"]
    assert_equal "Venez planter avec nous.", props["intro"]
    opportunity = props["opportunities"].sole
    assert_equal "Plantation d'hiver", opportunity["title"]
    assert_not_includes response.body, @map.name
  end

  test "an unknown team answers 404" do
    get internship_page_path("nobody-here")
    assert_response :not_found
  end

  test "join sends a signed-out visitor through the sign-in" do
    get join_internship_page_path(@team.slug)
    assert_redirected_to new_session_path
  end

  test "someone outside the team marks their interest, and every member is told" do
    sign_in_as users(:alice)
    assert_enqueued_emails 2 do
      post internship_page_path(@team.slug), params: { candidacy: {
        city: "Namur", latitude: 50.4669, longitude: 4.8675, availability: "Les samedis de mars",
        presentation: "Ancienne élève de la formation longue.", opportunity_ids: [ @opportunity.id ]
      } }
    end
    assert_redirected_to internship_page_path(@team.slug)
    candidacy = @team.internship_candidacies.sole
    assert_equal [ users(:alice), "Namur", "interested", [ @opportunity.id ] ], candidacy.values_at(:user, :city, :status, :opportunity_ids)
    assert_equal users(:alice).email_address, candidacy.email

    get internship_page_path(@team.slug), headers: inertia_headers
    props = response.parsed_body["props"]
    assert_equal "Namur", props.dig("candidacy", "city")
    # About 15 km from Namur to the map: rounded to 5 km.
    assert_equal 0, props["opportunities"].sole.dig("place", "distanceKm") % 5
  end

  test "the town is required" do
    sign_in_as users(:alice)
    post internship_page_path(@team.slug), params: { candidacy: { city: "" } }
    assert_equal 0, @team.internship_candidacies.count
  end

  test "a member of the team cannot sign up" do
    sign_in_as users(:bob)
    post internship_page_path(@team.slug), params: { candidacy: { city: "Liège" } }
    assert_equal 0, @team.internship_candidacies.count
    assert_equal I18n.t("internships.public.errors.member"), flash[:alert]
  end

  test "an offline page takes no candidacy" do
    @team.update!(internships_open: false)
    sign_in_as users(:alice)
    post internship_page_path(@team.slug), params: { candidacy: { city: "Namur" } }
    assert_equal 0, @team.internship_candidacies.count
  end

  test "the page needs the Team plan once billing is on" do
    with_billing do
      assert_not @team.internships_live?
      sign_in_as users(:alice)
      post internship_page_path(@team.slug), params: { candidacy: { city: "Namur" } }
      assert_equal 0, @team.internship_candidacies.count

      users(:michael).plan_grants.create!(plan_key: "bureau", starts_at: 1.day.ago, ends_at: 1.year.from_now)
      @team.update!(billing_user: users(:michael))
      assert @team.reload.internships_live?
    end
  end

  test "the person changes and withdraws their candidacy" do
    candidacy = @team.internship_candidacies.create!(user: users(:alice), city: "Namur")
    sign_in_as users(:alice)
    patch internship_page_path(@team.slug), params: { candidacy: { city: "Dinant", availability: "Juillet" } }
    assert_equal [ "Dinant", "Juillet" ], candidacy.reload.values_at(:city, :availability)

    delete internship_page_path(@team.slug)
    assert_not InternshipCandidacy.exists?(candidacy.id)
  end

  test "signing up takes over a candidacy imported under one's address" do
    imported = @team.internship_candidacies.create!(email: users(:alice).email_address, name: "Alice", city: "Namur", source: "my_semisto")
    sign_in_as users(:alice)
    assert_enqueued_emails 2 do
      post internship_page_path(@team.slug), params: { candidacy: { city: "Namur", availability: "Août" } }
    end
    assert_equal [ users(:alice), "Août", "my_semisto" ], imported.reload.values_at(:user, :availability, :source)
  end
end

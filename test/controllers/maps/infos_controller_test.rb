require "test_helper"

# « Informations »: the place, how to get there and the people behind the
# project. Contacts are for the people who work on the map.
class Maps::InfosControllerTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
    @map.update!(address: "Fonds d'Ahinvaux 1, 5530 Yvoir", project: {
      "who" => { "profile" => "collective", "people" => [
        { "name" => "Chris", "role" => "lead", "note" => "Sur place le mardi", "phone" => "0470 12 34 56", "email" => "chris@example.org" },
        { "name" => "Malau", "role" => "partner" }
      ] }
    })
  end

  test "the owner reads the address, directions and the people with their contacts" do
    sign_in_as users(:michael)
    get map_info_path(@map), headers: inertia_headers
    assert_response :success
    page = response.parsed_body
    assert_equal "maps/infos/show", page["component"]
    info = page["props"]["info"]
    assert_equal "Fonds d'Ahinvaux 1, 5530 Yvoir", info["address"]
    assert_equal [ 4.9075, 50.341 ], info["point"]
    assert_match %r{\Ahttps://www\.openstreetmap\.org/directions\?to=50\.341%2C4\.9075}, info["directionsUrl"]
    assert_equal "Wallonie", info.dig("region", "name")
    chris = info["people"].first
    assert_equal({ "name" => "Chris", "role" => "lead", "note" => "Sur place le mardi", "phone" => "0470 12 34 56", "email" => "chris@example.org" }, chris)
    assert_equal({ "name" => "Malau", "role" => "partner" }, info["people"].second)
    assert_equal "collective", info["profile"]
    assert page["props"]["canEdit"]
  end

  test "an editor reads the contacts too" do
    @map.memberships.create!(user: users(:bob), role: "editor")
    sign_in_as users(:bob)
    get map_info_path(@map), headers: inertia_headers
    assert_equal "chris@example.org", response.parsed_body.dig("props", "info", "people", 0, "email")
  end

  test "a viewer reads the place and the names, never the phones and e-mails" do
    sign_in_as users(:alice)
    get map_info_path(@map), headers: inertia_headers
    assert_response :success
    info = response.parsed_body.dig("props", "info")
    assert_equal "Fonds d'Ahinvaux 1, 5530 Yvoir", info["address"]
    assert_equal [ "Chris", "Malau" ], info["people"].map { _1["name"] }
    refute info["people"].any? { _1.key?("phone") || _1.key?("email") }
    assert_nil info["publicView"]
    refute response.parsed_body.dig("props", "canEdit")
    refute_includes response.body, "0470 12 34 56"
  end

  test "an editor learns whether the public view keeps the place quiet" do
    MapPublication.publish!(@map, by: users(:michael), title: "Ahinvaux", options: { "hide_place" => true })
    sign_in_as users(:michael)
    get map_info_path(@map), headers: inertia_headers
    assert_equal({ "hidesAddress" => true, "hidesPlace" => true }, response.parsed_body.dig("props", "info", "publicView"))
  end

  test "only the owner of an open map may rename it here" do
    sign_in_as users(:michael)
    get map_info_path(@map), headers: inertia_headers
    assert response.parsed_body.dig("props", "canRename")

    @map.update!(archived_at: Time.current)
    get map_info_path(@map), headers: inertia_headers
    refute response.parsed_body.dig("props", "canRename")

    @map.update!(archived_at: nil)
    @map.memberships.create!(user: users(:bob), role: "editor")
    sign_in_as users(:bob)
    get map_info_path(@map), headers: inertia_headers
    refute response.parsed_body.dig("props", "canRename")
  end

  test "someone without a role on the map does not see it" do
    sign_in_as users(:bob)
    get map_info_path(@map)
    assert_response :not_found
    refute_includes response.body, "chris@example.org"
  end
end

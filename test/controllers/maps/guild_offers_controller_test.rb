require "test_helper"

# What the ink of the 3D view can be asked: who holds a role here, what a word finds.
class Maps::GuildOffersControllerTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
    @michael = users(:michael)
    @michael.update!(admin: true)
    sign_in_as @michael
  end

  test "gives the species for each place of a guild" do
    get map_guild_offers_path(@map)
    assert_response :success
    roles = response.parsed_body["roles"]
    assert_equal GuildOffers::ROLES, roles.keys
    alder = roles["nitrogen"].sole
    assert_equal plant_species(:alder).id, alder.dig("item", "speciesId")
    assert_equal %w[item growth role why helps home source avoid chosen].sort, alder.keys.sort
    assert_no_match(/price/i, response.body)
  end

  test "a word finds a role or a species, and nothing is written by asking" do
    assert_no_difference [ "PaletteItem.count", "MapFeature.count" ] do
      get map_guild_offers_path(@map, q: "fixatrice")
      assert_equal "nitrogen", response.parsed_body["role"]
      get map_guild_offers_path(@map, q: "consoude")
    end
    assert_nil response.parsed_body["role"]
    assert_equal [ plant_species(:comfrey).id ], response.parsed_body["offers"].map { _1.dig("item", "speciesId") }
  end

  test "it belongs to those who try the new hand, on the maps they may edit" do
    @michael.update!(admin: false)
    get map_guild_offers_path(@map)
    assert_response :not_found
  end

  test "an admin who is not on the map finds nothing" do
    sign_in_as User.create!(email_address: "staff@example.org", name: "Staff", admin: true)
    get map_guild_offers_path(@map)
    assert_includes [ 403, 404 ], response.status
  end
end

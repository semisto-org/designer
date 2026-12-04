require "test_helper"
require "test_helpers/mcp_test_helper"

# The AI helps someone find the place and go there (« Informations »): it
# reads the address, the way there and who carries the project, never the
# people's phones and e-mails.
class McpGettingThereTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
    @map.update!(address: "Fonds d'Ahinvaux 1, 5530 Yvoir", project: {
      "who" => { "people" => [ { "name" => "Chris", "role" => "lead", "phone" => "0470 12 34 56", "email" => "chris@example.org" } ] }
    })
  end

  test "get_map gives the address, directions and the people without their contacts" do
    map, error = call_tool(personal_token(users(:michael)), "get_map", { map_id: @map.id })
    refute error, map
    there = map["getting_there"]
    assert_equal "Fonds d'Ahinvaux 1, 5530 Yvoir", there["address"]
    assert_equal [ 4.9075, 50.341 ], there["point"]
    assert_match %r{openstreetmap\.org/directions\?to=50\.341%2C4\.9075}, there["directions_url"]
    assert_match %r{/maps/#{@map.id}/info\z}, there["url"]
    assert_equal [ { "name" => "Chris", "role" => "lead" } ], there["people"]
    refute_includes map.to_json, "0470 12 34 56"
    refute_includes map.to_json, "chris@example.org"
  end
end

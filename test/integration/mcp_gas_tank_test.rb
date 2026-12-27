require "test_helper"
require "test_helpers/mcp_test_helper"

# A gas tank is one of the networks: an editor's AI reads its card on request, a viewer's never does.
class McpGasTankTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
    @tank = @map.features.create!(layer: "networks", kind: "gas_tank", geometry: { "type" => "Point", "coordinates" => [ 4.95, 50.3 ] },
                                  properties: { "tank_type" => "buried", "capacity_l" => 2750, "installed_on" => "2019-05-14" })
  end

  test "its capacity and installation date are read with the networks only" do
    tanks = lambda do |user, **args|
      data, error = call_tool(personal_token(users(user)), "list_features", { map_id: @map.id, kind: "gas_tank", **args })
      refute error, data
      data["features"]
    end
    assert_empty tanks.(:michael)
    assert_empty tanks.(:alice, include_networks: true)
    card = tanks.(:michael, include_networks: true).sole["properties"]
    assert_equal({ "tank_type" => "buried", "capacity_l" => 2750, "installed_on" => "2019-05-14" }, card.slice("tank_type", "capacity_l", "installed_on"))
  end
end

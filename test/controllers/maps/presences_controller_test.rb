require "test_helper"

class Maps::PresencesControllerTest < ActionDispatch::IntegrationTest
  setup { MapPresence.store = ActiveSupport::Cache::MemoryStore.new }
  teardown { MapPresence.store = nil }

  test "« Mes cartes » learns who is on my maps, never on others'" do
    map = maps(:ahinvaux) # owner: michael, viewer: alice
    alice = users(:alice)
    MapPresence.record(map.id, client: "x", user: { id: alice.id, name: "Alice", avatarUrl: nil }, page: "palette")
    MapPresence.record(map.id + 1000, client: "y", user: { id: alice.id, name: "Alice", avatarUrl: nil }, page: "map")

    sign_in_as users(:michael)
    get maps_presence_path
    assert_response :success
    assert_equal({ map.id.to_s => [ { "id" => alice.id, "name" => "Alice", "avatarUrl" => nil, "page" => "palette" } ] }, response.parsed_body["maps"])

    sign_in_as alice
    get maps_presence_path
    assert_equal({}, response.parsed_body["maps"])
  end
end

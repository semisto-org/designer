require "test_helper"

class MapPresenceChannelTest < ActionCable::Channel::TestCase
  setup { @map = maps(:ahinvaux) }

  test "people who can open the map join, strangers are rejected" do
    stub_connection current_user: users(:alice)
    subscribe map_id: @map.id, client: "tab-a"
    assert subscription.confirmed?
    assert_has_stream_for @map

    stub_connection current_user: users(:bob)
    subscribe map_id: @map.id, client: "tab-b"
    assert subscription.rejected?
  end

  test "here says where the tab is, with the name from the server" do
    stub_connection current_user: users(:michael)
    subscribe map_id: @map.id, client: "tab-a"
    perform :here, "page" => "palette", "selectedId" => "12", "focus" => "species:3", "user" => { "name" => "Someone else" }

    message = JSON.parse(broadcasts(MapPresenceChannel.broadcasting_for(@map)).last)
    assert_equal "here", message["type"]
    assert_equal "palette", message["page"]
    assert_equal 12, message["selectedId"]
    assert_equal "species:3", message["focus"]
    assert_equal "tab-a", message["client"]
    assert_equal users(:michael).display_name, message.dig("user", "name")
  end

  test "move keeps only a sane view and cursor" do
    stub_connection current_user: users(:michael)
    subscribe map_id: @map.id, client: "tab-a"
    perform :move, "view" => { "center" => [ 4.9, 50.3 ], "zoom" => 99, "bearing" => 10, "pitch" => 30 }, "cursor" => [ 400, 50 ]

    message = JSON.parse(broadcasts(MapPresenceChannel.broadcasting_for(@map)).last)
    assert_equal({ "center" => [ 4.9, 50.3 ], "zoom" => 24.0, "bearing" => 10.0, "pitch" => 30.0 }, message["view"])
    assert_nil message["cursor"]
  end

  test "watch asks a tab for its view or cursor, leaving says goodbye" do
    stub_connection current_user: users(:alice)
    subscribe map_id: @map.id, client: "tab-b"
    perform :watch, "target" => "tab-a", "view" => true, "cursor" => false
    stream = MapPresenceChannel.broadcasting_for(@map)
    message = JSON.parse(broadcasts(stream).last)
    assert_equal({ "type" => "watch", "target" => "tab-a", "view" => true, "cursor" => false, "client" => "tab-b" }, message.except("user"))

    unsubscribe
    assert_equal "leave", JSON.parse(broadcasts(stream).last)["type"]
  end
end

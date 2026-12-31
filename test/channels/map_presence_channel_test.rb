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

  test "a rejected tab that still talks sends nothing and does not fail" do
    stub_connection current_user: users(:bob)
    subscribe map_id: @map.id, client: "tab-b"
    assert subscription.rejected?
    subscription.unsubscribe_from_channel
    talk_after_rejection
    assert_empty broadcasts(MapPresenceChannel.broadcasting_for(@map))

    stub_connection current_user: users(:michael)
    subscribe map_id: 0, client: "tab-c"
    assert subscription.rejected?
    talk_after_rejection
  end

  def talk_after_rejection
    # A message can still arrive before the tab hears it was turned away.
    assert_nothing_raised do
      subscription.perform_action("action" => "here", "page" => "finances")
      subscription.perform_action("action" => "move", "cursor" => [ 4.9, 50.3 ])
      subscription.perform_action("action" => "look", "point" => [ 4.9, 50.3 ])
      subscription.perform_action("action" => "watch", "target" => "tab-a", "view" => true)
    end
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

  test "here says when the tab is the phone app, and nothing else" do
    stub_connection current_user: users(:michael)
    subscribe map_id: @map.id, client: "phone-a"
    perform :here, "page" => "map", "device" => "phone"
    assert_equal "phone", JSON.parse(broadcasts(MapPresenceChannel.broadcasting_for(@map)).last)["device"]

    perform :here, "page" => "map", "device" => "<script>"
    assert_nil JSON.parse(broadcasts(MapPresenceChannel.broadcasting_for(@map)).last)["device"]
  end

  test "move keeps only a sane view and cursor" do
    stub_connection current_user: users(:michael)
    subscribe map_id: @map.id, client: "tab-a"
    perform :move, "view" => { "center" => [ 4.9, 50.3 ], "zoom" => 99, "bearing" => 10, "pitch" => 30 }, "cursor" => [ 400, 50 ]

    message = JSON.parse(broadcasts(MapPresenceChannel.broadcasting_for(@map)).last)
    assert_equal({ "center" => [ 4.9, 50.3 ], "zoom" => 24.0, "bearing" => 10.0, "pitch" => 30.0 }, message["view"])
    assert_nil message["cursor"]
  end

  test "the year and the season go with the view, only sane ones" do
    stub_connection current_user: users(:michael)
    subscribe map_id: @map.id, client: "tab-a"
    stream = MapPresenceChannel.broadcasting_for(@map)
    perform :move, "moment" => { "year" => 15, "season" => "summer", "notes" => "<script>" }
    message = JSON.parse(broadcasts(stream).last)
    assert_equal({ "year" => 15.0, "season" => "summer" }, message["moment"])
    assert_not message.key?("view")

    perform :move, "moment" => { "year" => 9999, "season" => "winter" }
    assert_equal 60.0, JSON.parse(broadcasts(stream).last).dig("moment", "year")
    perform :move, "moment" => { "year" => 15, "season" => "monsoon" }, "cursor" => [ 4.9, 50.3 ]
    assert_not JSON.parse(broadcasts(stream).last).key?("moment")
  end

  test "look points the others to a spot or a row, keeping only sane values" do
    stub_connection current_user: users(:michael)
    subscribe map_id: @map.id, client: "tab-a"
    perform :look, "page" => "map", "point" => [ 4.9, 50.3 ]
    message = JSON.parse(broadcasts(MapPresenceChannel.broadcasting_for(@map)).last)
    assert_equal [ "look", "map", [ 4.9, 50.3 ], nil ], message.values_at("type", "page", "point", "focus")

    perform :look, "page" => "Tasks!", "point" => [ 999, 0 ], "focus" => "task:12"
    message = JSON.parse(broadcasts(MapPresenceChannel.broadcasting_for(@map)).last)
    assert_equal [ "map", nil, "task:12" ], message.values_at("page", "point", "focus")
  end

  test "watch asks a tab for its view or cursor, leaving says goodbye" do
    stub_connection current_user: users(:alice)
    subscribe map_id: @map.id, client: "tab-b"
    perform :watch, "target" => "tab-a", "view" => true, "cursor" => false
    stream = MapPresenceChannel.broadcasting_for(@map)
    message = JSON.parse(broadcasts(stream).last)
    assert_equal({ "type" => "watch", "target" => "tab-a", "view" => true, "cursor" => false, "client" => "tab-b" }, message.except("user"))

    subscription.unsubscribe_from_channel
    assert_equal "leave", JSON.parse(broadcasts(stream).last)["type"]
  end
end

require "test_helper"

class MapActivityChannelTest < ActionCable::Channel::TestCase
  test "people who can open the map subscribe, others are rejected" do
    map = maps(:ahinvaux)
    stub_connection current_user: users(:alice)
    subscribe map_id: map.id
    assert subscription.confirmed?
    assert_has_stream_for map

    stub_connection current_user: users(:bob)
    subscribe map_id: map.id
    assert subscription.rejected?
  end

  test "a new photo album and its removal are announced" do
    map = maps(:ahinvaux)
    stream = MapActivityChannel.broadcasting_for(map)

    album = map.photo_albums.create!(name: "Verger")
    assert_equal({ "scope" => "photos", "type" => "photo_album", "action" => "create", "id" => album.id, "actorId" => nil }, JSON.parse(broadcasts(stream).last))

    album.destroy!
    assert_equal "destroy", JSON.parse(broadcasts(stream).last)["action"]
  end
end

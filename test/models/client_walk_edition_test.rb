require "test_helper"
require_relative "../test_helpers/client_walk_test_helper"

class ClientWalkEditionTest < ActiveSupport::TestCase
  include ClientWalkTestHelper

  setup do
    @map = walking_map
    @walk = ClientWalk.for(@map)
    @walk.keep!(stop)
  end

  test "what was looked at is what is given, whatever happens to the map meanwhile" do
    pond = @map.features.create!(layer: "water", kind: "pond", geometry: square(lng: 4.9001, lat: 50.3401, size: 0.00004), properties: { "depth_m" => 1.4 })
    edition = ClientWalkEdition.freeze!(@walk, exaggeration: 1.5)
    looked_at = edition.snapshot.deep_dup
    pond.update!(properties: { "depth_m" => 2.2 })
    @walk.edit!("halte1", "sentence" => "Autre chose")
    edition.share!
    assert_equal looked_at, @walk.shared.snapshot
    assert_equal 1.5, looked_at["exaggeration"]
    assert_equal 1.4, looked_at["features"].sole.dig("properties", "depth_m")
    assert @walk.changed_since_shared?
    @walk.edit!("halte1", "sentence" => stop["sentence"])
    assert_not @walk.changed_since_shared?
  end

  test "one is looked at, one is given, never more; the files of the others go" do
    first = ClientWalkEdition.freeze!(@walk)
    second = ClientWalkEdition.freeze!(@walk)
    assert_equal [ second ], @walk.editions.to_a
    second.share!
    third = ClientWalkEdition.freeze!(@walk)
    assert_equal second, @walk.shared
    third.share!
    assert_equal [ third ], @walk.editions.reload.to_a
    assert_empty ActiveStorage::Attachment.where(record_type: "ClientWalkEdition", record_id: [ first.id, second.id ])
  end

  test "the last link taken back erases the copy and its files" do
    guest, = given_walk(@map, stops: [])
    other = invite_client(@map, name: "Paul", email: "paul@example.org")
    other.open_walk!
    token = guest.walk_token
    assert_operator token.size, :>=, 32
    assert_not_equal token, other.walk_token
    assert_not_equal token, guest.token
    guest.open_walk!
    assert_equal token, guest.walk_token, "the same link as long as it is not taken back"

    guest.close_walk!
    assert @walk.shared, "someone else still has it"
    assert_difference -> { ActiveStorage::Attachment.where(record_type: "ClientWalkEdition").count }, -4 do
      other.revoke!
    end
    assert_nil @walk.shared
    assert_empty @walk.editions.reload
    guest.open_walk!
    assert_not_equal token, guest.walk_token, "a link given again is another one"
  end

  test "it goes with the map" do
    given_walk(@map, stops: [])
    @map.destroy!
    assert_empty ClientWalk.where(id: @walk.id)
    assert_empty ClientWalkEdition.where(client_walk_id: @walk.id)
  end

  test "without a relief there is nothing to walk on" do
    @map.terrain.destroy!
    assert_raises(ClientWalk::Refused) { ClientWalkEdition.freeze!(ClientWalk.find(@walk.id)) }
  end
end

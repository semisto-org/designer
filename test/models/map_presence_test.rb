require "test_helper"

class MapPresenceTest < ActiveSupport::TestCase
  setup { MapPresence.store = ActiveSupport::Cache::MemoryStore.new }
  teardown { MapPresence.store = nil }

  def chris = { id: 7, name: "Chris", avatarUrl: nil }

  test "one face per person on each map, oneself left out, gone when the tab closes" do
    MapPresence.record(1, client: "a", user: chris, page: "map")
    MapPresence.record(1, client: "b", user: chris, page: "offer")
    MapPresence.record(1, client: "c", user: { id: 9, name: "Michael" }, page: "map")
    MapPresence.record(2, client: "d", user: { id: 9, name: "Michael" }, page: "palette")

    assert_equal({ 1 => [ { id: 7, name: "Chris", avatarUrl: nil, page: "offer" } ] }, MapPresence.on([ 1, 2, 3 ], except: 9))

    MapPresence.forget(1, "a")
    MapPresence.forget(1, "b")
    assert_equal({}, MapPresence.on([ 1 ], except: 9))
  end

  test "a tab that stopped talking is forgotten" do
    MapPresence.record(1, client: "a", user: chris, page: "map")
    travel MapPresence::LIFETIME + 1.second do
      assert_equal({}, MapPresence.on([ 1 ]))
    end
  end
end

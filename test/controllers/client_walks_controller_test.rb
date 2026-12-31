require "test_helper"
require_relative "../test_helpers/client_walk_test_helper"
require_relative "../test_helpers/collab_test_helper"

# The client's walk: no account, a secret address, what they answer.
class ClientWalksControllerTest < ActionDispatch::IntegrationTest
  include ClientWalkTestHelper

  setup do
    @map = walking_map
    @guest, @edition = given_walk(@map)
    @channel = @guest.client_channel
    @path = "/balade/#{@guest.walk_token}"
  end

  # The tests' cache forgets everything: here it counts, as the real one does.
  def counting
    counts = Hash.new(0)
    store = ClientWalksController.cache_store
    store.define_singleton_method(:increment) { |key, amount = 1, **| counts[key] += amount }
    yield
  ensure
    store.singleton_class.remove_method(:increment)
  end

  def answer(body = "Ici, l'eau reste", path: @path, **place)
    post "#{path}/answers", params: { answer: { body:, lng: 4.9001, lat: 50.3401 }.merge(place) }, as: :json
  end

  test "the page opens on the walk that was given, in the client's language" do
    @guest.update!(locale: "nl")
    get @path, headers: inertia_headers
    assert_response :success
    assert_equal "client_walks/show", json["component"]
    assert_equal "nl", json["props"]["locale"]
    assert_equal [ "Claire Dumont", @map.owner.display_name, true ], json["props"].values_at("me", "host", "open")
    assert_equal [ "La mare" ], json.dig("props", "walk", "stops").map { _1["name"] }
    get "#{@path}?lang=fr", headers: inertia_headers
    assert_equal "fr", json["props"]["locale"]
    assert_equal "fr", @guest.reload.locale
  end

  test "its files are light, compressed for whoever reads that, and not sent twice" do
    get "#{@path}/terrain/grid", headers: { "Accept-Encoding" => "gzip" }
    assert_equal "gzip", response.headers["Content-Encoding"]
    packed = response.body
    etag = response.headers["ETag"]
    get "#{@path}/terrain/grid", headers: { "Accept-Encoding" => "identity" }
    assert_nil response.headers["Content-Encoding"]
    assert_equal ActiveSupport::Gzip.decompress(packed).b, response.body.b
    assert_equal "application/octet-stream", response.media_type
    get "#{@path}/terrain/grid", headers: { "If-None-Match" => etag }
    assert_response :not_modified
    get "#{@path}/terrain/texture"
    assert_equal "image/jpeg", response.media_type
  end

  test "the answer reaches the conversation, at its place, and tells nothing of it" do
    @channel.messages.create!(author: @map.owner, body: "Entre nous")
    assert_enqueued_with(job: ChannelNotificationJob) { answer }
    assert_response :created
    assert_equal %w[body id location], json.keys.sort
    message = @channel.messages.last
    assert_equal [ @guest, "Ici, l'eau reste" ], [ message.client_guest, message.body ]
    assert_in_delta 4.9001, message.lnglat.first, 1e-7
    # Far from the land it is words without a place.
    answer("Et là ?", lng: 0.1, lat: 45)
    assert_response :created
    assert_nil json["location"]
    answer("Sans lieu", lng: nil, lat: nil)
    assert_response :created
  end

  test "answers are bounded" do
    assert_no_difference -> { ClientMessage.count } do
      answer(" ")
      assert_response :unprocessable_entity
      answer("x" * (ClientWalksController::ANSWER_LENGTH + 1))
      assert_response :unprocessable_entity
      post "#{@path}/answers", params: {}, as: :json
      assert_response :bad_request
    end
    counting do
      10.times { answer }
      assert_response :created
      answer
      assert_response :too_many_requests
      assert_equal I18n.t("relief_walk.page.errors.rate_limited"), json["message"]
      other = invite_client(@map, name: "Paul", email: "paul@example.org").tap(&:open_walk!)
      answer(path: "/balade/#{other.walk_token}")
      assert_response :created, "each link counts for itself"
    end
  end

  test "taken back, everything stops at once" do
    addresses = [ @path, "#{@path}/terrain/grid", "#{@path}/terrain/texture" ]
    addresses.each { |address| get(address) && assert_response(:success, address) }
    @guest.close_walk!
    addresses.each { |address| get(address) && assert_response(:gone, address) }
    get @path, headers: inertia_headers
    assert_equal "client_walks/gone", json["component"]
    assert_no_difference(-> { ClientMessage.count }) { answer }
    assert_response :gone
    assert_empty ClientWalkEdition.where(id: @edition.id)
  end

  test "someone taken out of the conversation loses the walk too" do
    @guest.revoke!
    get @path
    assert_response :gone
  end

  test "a conversation's address opens no walk, a walk's no conversation, a public map's neither" do
    get "/balade/#{@guest.token}"
    assert_response :gone
    get "/conversation/#{@guest.walk_token}"
    assert_includes [ 404, 410 ], response.status
    publication = MapPublication.publish!(@map, by: @map.owner)
    get "/p/#{@guest.walk_token}"
    assert_response :not_found
    get "/balade/#{publication.token}"
    assert_response :not_found
  end

  test "an older copy is not reachable, nor one only looked at" do
    ClientWalk.for(@map).edit!("halte1", "sentence" => "Pas encore")
    looked_at = ClientWalkEdition.freeze!(ClientWalk.for(@map))
    get @path, headers: inertia_headers
    assert_equal "Ici, l'eau reste.", json.dig("props", "walk", "stops", 0, "sentence")
    looked_at.share!
    get @path, headers: inertia_headers
    assert_equal "Pas encore", json.dig("props", "walk", "stops", 0, "sentence")
  end

  test "once the project no longer has a client channel, the walk is read, not answered" do
    on_plan({}) do
      get @path, headers: inertia_headers
      assert_response :success
      assert_equal false, json["props"]["open"]
      assert_no_difference(-> { ClientMessage.count }) { answer }
      assert_response :forbidden
    end
  end
end

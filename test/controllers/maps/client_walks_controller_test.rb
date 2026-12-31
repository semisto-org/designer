require "test_helper"
require_relative "../../test_helpers/client_walk_test_helper"
require_relative "../../test_helpers/collab_test_helper"

# Composing the walk and giving it: the admins with the stroke hand, on their maps.
class Maps::ClientWalksControllerTest < ActionDispatch::IntegrationTest
  include ClientWalkTestHelper

  setup do
    @map = walking_map
    @base = "/maps/#{@map.id}/client_walk"
    sign_in_as users(:michael)
  end

  def keep(id, at: nil, **rest) = post("#{@base}/stops", params: { stop: stop(id, **rest), at: }, as: :json)
  def names = json["stops"].map { _1["id"] }

  def look_at
    post "#{@base}/editions", params: { exaggeration: 1.5 }, as: :json
    assert_response :created
    json
  end

  test "for anyone but an admin none of it exists, on the server either" do
    keep "halte1"
    edition = look_at
    guest = invite_client(@map)
    message = guest.client_channel.messages.create!(client_guest: guest, body: "Ici", location: [ 4.9001, 50.3401 ])
    everything = lambda do |status|
      { get: [ @base, "#{@base}/editions/#{edition["id"]}", "#{@base}/editions/#{edition["id"]}/terrain/grid" ],
        post: [ "#{@base}/stops", "#{@base}/editions", "#{@base}/links", "#{@base}/looks" ],
        patch: [ "#{@base}/stops/halte1" ], delete: [ "#{@base}/stops/halte1", "#{@base}/links/#{guest.id}" ] }.each do |verb, paths|
        paths.each do |path|
          public_send(verb, path, params: (verb == :get ? nil : { stop: stop("halte2"), edition_id: edition["id"], guest_id: guest.id, message_id: message.id }), as: :json)
          assert_response status, "#{verb} #{path}"
        end
      end
    end
    users(:michael).update!(admin: false)
    everything.(:not_found)
    # An editor of the map, not an admin.
    add_member(@map, users(:alice), "editor")
    sign_in_as users(:alice)
    everything.(:not_found)
    # An admin who is nobody on this map.
    users(:bob).update!(admin: true)
    sign_in_as users(:bob)
    everything.(:not_found)
    delete session_path
    assert_nil guest.reload.walk_token
    assert_equal [ "halte1" ], ClientWalk.for(@map).stops.map { _1["id"] }
  end

  test "an admin who edits the map composes; one who only reads it does not" do
    alice = add_member(@map, users(:alice), "editor").tap { _1.update!(admin: true) }
    sign_in_as alice
    keep "halte1"
    assert_response :created
    bob = add_member(@map, users(:bob), "viewer").tap { _1.update!(admin: true) }
    sign_in_as bob
    keep "halte2"
    assert_includes [ 403, 404 ], response.status
    assert_equal 1, ClientWalk.for(@map).stops.size
  end

  test "stops: kept, told, moved, taken away and brought back" do
    keep "halte1"
    assert_response :created
    keep "halte2"
    keep "halte3", at: 0
    assert_equal %w[halte3 halte1 halte2], names
    patch "#{@base}/stops/halte1", params: { stop: { sentence: "Autre phrase" }, at: 0 }, as: :json
    assert_equal %w[halte1 halte3 halte2], names
    assert_equal [ "La mare", "Autre phrase" ], json["stops"].first.values_at("name", "sentence")
    delete "#{@base}/stops/halte3", as: :json
    assert_equal [ %w[halte1 halte2], 1 ], [ names, json.dig("taken", "at") ]
    post "#{@base}/stops", params: json["taken"], as: :json
    assert_equal %w[halte1 halte3 halte2], names
    delete "#{@base}/stops/halte9", as: :json
    assert_response :conflict
    assert_equal I18n.t("relief_walk.errors.gone"), json["message"]
    assert_equal 3, json["walk"]["stops"].size
    keep "halte4", view: { center: [ 1 ] }
    assert_response :unprocessable_entity
  end

  test "looked at as the client will see it, then given: the same copy, by a secret address of their own" do
    post "#{@base}/editions", as: :json
    assert_response :unprocessable_entity
    keep "halte1"
    edition = look_at
    get edition["path"], headers: inertia_headers
    assert_equal "client_walks/show", json["component"]
    seen = json["props"]
    assert_equal false, seen.dig("preview", "shared")
    assert_not seen.dig("preview", "desk").key?("answers")

    post "#{@base}/links", params: { edition_id: edition["id"], guest: { name: "Claire Dumont", email: "claire@example.org" } }, as: :json
    assert_response :created
    assert_match %r{\A/walk/[A-Za-z0-9]{40}\z}, json.dig("link", "path")
    link = json.dig("link", "path")
    guest_id = json.dig("link", "guestId")
    assert_not json.dig("walk", "shared", "changed")
    get link, headers: inertia_headers
    assert_equal seen["walk"], json["props"]["walk"], "what was looked at is what the client opens"
    assert_not json["props"].key?("preview")

    # To someone already of the conversation: another address, the same copy.
    paul = invite_client(@map, name: "Paul", email: "paul@example.org")
    post "#{@base}/links", params: { edition_id: edition["id"], guest_id: paul.id }, as: :json
    assert_response :created
    assert_equal 2, json["walk"]["links"].size
    delete "#{@base}/links/#{guest_id}", as: :json
    assert_equal [ "Paul" ], json["walk"]["links"].map { _1["name"] }
    get link
    assert_response :gone
    get paul.reload.walk_path
    assert_response :success
    delete "#{@base}/links/#{paul.id}", as: :json
    assert_nil json["walk"]["shared"]
    get edition["path"]
    assert_response :not_found
  end

  test "what changed since it was given is told by the names of the stops, and given in one gesture" do
    %w[halte1 halte2 halte3].each { |id| keep id, name: "Halte #{id.last}" }
    guest = invite_client(@map)
    post "#{@base}/links", params: { edition_id: look_at["id"], guest_id: guest.id }, as: :json
    link = json.dig("link", "path")
    assert_nil json.dig("walk", "shared", "difference")

    delete "#{@base}/stops/halte1", as: :json
    patch "#{@base}/stops/halte3", params: { stop: { sentence: "Autre phrase" }, at: 0 }, as: :json
    keep "halte4", name: "La terrasse"
    assert json.dig("shared", "changed")
    assert_equal({ "added" => [ "La terrasse" ], "removed" => [ "Halte 1" ], "edited" => [ "Halte 3" ], "moved" => true }, json.dig("shared", "difference"))
    read = json["version"]
    get link, headers: inertia_headers
    assert_equal %w[halte1 halte2 halte3], json.dig("props", "walk", "stops").map { _1["id"] }, "the client still opens what was given"

    # Someone changes it between the reading and the giving: nothing leaves, and what is new comes back to be read.
    patch "#{@base}/stops/halte4", params: { stop: { name: "Le banc" } }, as: :json
    assert_no_difference(-> { ClientWalkEdition.count }) { post "#{@base}/editions", params: { version: read }, as: :json }
    assert_response :conflict
    assert_equal I18n.t("relief_walk.errors.moved"), json["message"]
    assert_equal [ "Le banc" ], json.dig("walk", "shared", "difference", "added")

    post "#{@base}/editions", params: { version: json.dig("walk", "version") }, as: :json
    assert_response :created
    post "#{@base}/links", params: { edition_id: json["id"], guest_id: guest.id }, as: :json
    assert_equal [ link, false, nil ], [ json.dig("link", "path"), json.dig("walk", "shared", "changed"), json.dig("walk", "shared", "difference") ]
    get link, headers: inertia_headers
    assert_equal %w[halte3 halte2 halte4], json.dig("props", "walk", "stops").map { _1["id"] }
  end

  test "what a client wrote without a place is told until the team writes, never on the preview" do
    keep "halte1"
    guest = invite_client(@map, name: "Claire Dumont")
    messages = guest.client_channel.messages
    messages.create!(client_guest: guest, body: "Vieux").update_columns(created_at: 4.months.ago)
    get @base, as: :json
    assert_nil json["elsewhere"]
    messages.create!(client_guest: guest, body: "Une question")
    last = messages.create!(client_guest: guest, body: "Et une autre")
    messages.create!(client_guest: guest, body: "Ici", location: [ 4.9001, 50.3401 ])
    get @base, as: :json
    assert_equal({ "count" => 2, "id" => last.id, "name" => "Claire Dumont" }, json["elsewhere"])
    assert_equal [ "Ici" ], json["answers"].map { _1["body"] }
    get look_at["path"], headers: inertia_headers
    assert_not json.dig("props", "preview", "desk").key?("elsewhere")
    travel 1.minute
    messages.create!(author: users(:michael), body: "Voilà")
    get @base, as: :json
    assert_nil json["elsewhere"]
  end

  test "an answer says where the team's reply will reach its writer" do
    keep "halte1"
    guest = invite_client(@map)
    post "#{@base}/links", params: { edition_id: look_at["id"], guest_id: guest.id }, as: :json
    guest.client_channel.messages.create!(client_guest: guest, body: "Ici", location: [ 4.9001, 50.3401 ])
    reach = -> { get(@base, as: :json); json["answers"].sole["reach"] }
    assert_equal "walk", reach.call
    delete "#{@base}/links/#{guest.id}", as: :json
    assert_equal "conversation", reach.call
    get "/conversation/#{guest.reload.token}"
    assert_response :success, "its own link outlives the walk's"
    guest.revoke!
    assert_equal "none", reach.call
  end

  test "giving it sends no e-mail by itself" do
    keep "halte1"
    edition = look_at
    assert_no_enqueued_emails do
      post "#{@base}/links", params: { edition_id: edition["id"], guest: { name: "Claire", email: "claire@example.org" } }, as: :json
    end
    assert_response :created
    post "#{@base}/links", params: { edition_id: edition["id"], guest: { name: "", email: "x" } }, as: :json
    assert_response :unprocessable_entity
  end

  test "what clients answered on the land comes back to it, and becomes something to go and see" do
    keep "halte1"
    guest = invite_client(@map)
    messages = guest.client_channel.messages
    old = messages.create!(client_guest: guest, body: "Vieux", location: [ 4.9001, 50.3401 ])
    old.update_column(:created_at, 100.days.ago)
    messages.create!(client_guest: guest, body: "Sans lieu")
    messages.create!(author: users(:michael), body: "De nous", location: [ 4.9001, 50.3401 ])
    said = messages.create!(client_guest: guest, body: "Ici, l'eau reste tout l'hiver", location: [ 4.9001, 50.3401 ])
    pond = @map.features.create!(layer: "water", kind: "pond", geometry: square(lng: 4.90008, lat: 50.34008, size: 0.00004), properties: {})

    get @base, as: :json
    assert_equal [ said.id ], json["answers"].map { _1["id"] }
    assert_equal [ "Claire Dumont", "halte1", false, nil ], json["answers"].sole.values_at("author", "stopId", "answered", "look")

    2.times { post "#{@base}/looks", params: { message_id: said.id }, as: :json }
    assert_response :ok
    task = @map.tasks.find_by!(key: "client_answer:#{said.id}")
    assert_equal 1, @map.tasks.where(title: said.body).count
    assert_equal [ pond ], task.features.to_a
    assert_includes task.notes, "/messages"
    assert_equal({ "taskId" => task.id, "done" => false }, json.dig("walk", "answers", 0, "look"))

    messages.create!(author: users(:michael), body: "Merci", parent: said)
    get @base, as: :json
    assert json.dig("answers", 0, "answered")
    # A message of the team is not a client's answer.
    post "#{@base}/looks", params: { message_id: messages.where(client_guest_id: nil).first.id }, as: :json
    assert_response :not_found
  end

  test "the plan of the client channel decides here too" do
    keep "halte1"
    on_plan({}) do
      keep "halte2"
      assert_response :forbidden
      post "#{@base}/editions", as: :json
      assert_response :forbidden
    end
  end

  test "a link is taken back whatever became of the plan or of the map" do
    guest, = given_walk(@map)
    on_plan({}) do
      get @base, as: :json
      assert_equal [ guest.id ], json["links"].map { _1["guestId"] }
      @map.update!(archived_at: Time.current)
      delete "#{@base}/links/#{guest.id}", as: :json
      assert_response :success
    end
    assert_nil guest.reload.walk_token
    assert_empty ClientWalk.for(@map).editions
  end
end

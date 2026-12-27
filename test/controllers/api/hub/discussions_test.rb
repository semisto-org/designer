require "test_helper"
require_relative "../../../test_helpers/teams_test_helper"

# My Semisto reads the discussions of its team's maps (HubLink).
class Api::Hub::DiscussionsTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
    @owner = @map.owner
    @lou = make_user("Lou")
    @team = make_team("Semisto", admin: @owner, members: [ @lou ])
    @map.update!(organization: @team)
    @key = HubLink.issue!(@team, by: @owner)
  end

  test "lists the team's projects as the member sees them, and nothing of the rest" do
    say @owner, "On garde le **vieux** pommier"
    mine = Map.create!(name: "Mon jardin", owner: @lou, region: @map.region, boundary: @map.boundary)
    Comment.create!(commentable: mine, author: @lou, body: "Privé")

    read "/api/hub/rooms"
    assert_response :success
    room = json["rooms"].sole
    assert_equal [ @map.id, @map.name, 1 ], room.values_at("id", "name", "unread")
    assert_equal [ @owner.display_name, "On garde le vieux pommier" ], room["last"].values_at("author", "body")
    assert_equal "http://www.example.com/messages/maps/#{@map.id}", room["url"]

    read "/api/hub/maps/#{mine.id}/messages"
    assert_response :not_found
  end

  test "reads a discussion with its threads, and leaves it unread" do
    first = say(@owner, "Et la mare ?")
    say(@lou, "Plus bas", parent: first)
    gone = say(@owner, "Oups")
    gone.soft_delete!
    read "/api/hub/maps/#{@map.id}/messages"
    assert_response :success
    assert_equal [ [ nil, "Et la mare ?" ], [ first.id, "Plus bas" ] ], json["messages"].map { _1.values_at("parentId", "body") }
    refute json["older"]
    assert_nil CommentRead.find_by(user: @lou, commentable: @map)

    # One read state for the two apps.
    post "/api/hub/maps/#{@map.id}/read", headers: { "Authorization" => "Bearer #{@key}", "X-Member-Emails" => @lou.email_address }
    assert_response :no_content
    read "/api/hub/rooms"
    assert_equal 0, json["rooms"].sole["unread"]
  end

  test "the level chosen over there is the one here, and marks who reads there" do
    membership = @team.memberships.find_by!(user: @lou)
    assert_nil membership.hub_seen_at
    headers = { "Authorization" => "Bearer #{@key}", "X-Member-Emails" => @lou.email_address }
    put "/api/hub/maps/#{@map.id}/level", params: { level: "mentions" }, headers:, as: :json
    assert_response :no_content
    assert_equal "mentions", CommentSubscription.chat_level(@lou, @map)
    assert membership.reload.hub_seen_at
    put "/api/hub/maps/#{@map.id}/level", params: { level: "loud" }, headers:, as: :json
    assert_equal [ 422, "invalid" ], [ response.status, json["code"] ]
    read "/api/hub/maps/#{@map.id}/messages"
    assert_equal "mentions", json["level"]
  end

  test "goes back page by page, answers with their message" do
    roots = Array.new(62) { |i| say(@owner, "Message #{i}") }
    say(@lou, "Tardif", parent: roots.first)
    read "/api/hub/maps/#{@map.id}/messages"
    assert json["older"]
    oldest = json["messages"].first["id"]
    assert_equal roots[2].id, oldest
    read "/api/hub/maps/#{@map.id}/messages?before=#{oldest}"
    assert_equal [ "Message 0", "Message 1", "Tardif" ], json["messages"].pluck("body")
    refute json["older"]
  end

  test "gives a voice note by a short link, never of another map" do
    message = Comment.new(commentable: @map, author: @owner, body: "")
    message.voice_recording = Collab::VoiceRecording.read(file_fixture("voice.webm").to_s)
    message.save!
    read "/api/hub/maps/#{@map.id}/messages"
    assert_equal 2, json["messages"].sole.dig("voice", "seconds")
    refute json["messages"].sole["voice"].key?("url")
    read "/api/hub/maps/#{@map.id}/messages/#{message.id}/voice"
    get json["url"]
    assert_equal "audio/mp4", response.media_type
    message.soft_delete!
    read "/api/hub/maps/#{@map.id}/messages/#{message.id}/voice"
    assert_response :not_found
  end

  test "asks for a good key and for one member of the team" do
    read "/api/hub/rooms", key: "thl_#{'a' * 40}"
    assert_response :unauthorized
    read "/api/hub/rooms", emails: "nobody@example.org"
    assert_equal [ 403, "unknown_member" ], [ response.status, json["code"] ]
    read "/api/hub/rooms", emails: "#{@lou.email_address}, #{@owner.email_address}"
    assert_equal "several_members", json["code"]
    read "/api/hub/rooms", emails: "old@example.org, #{@lou.email_address.upcase}"
    assert_response :success

    # Out of the team: out at once. A new key: the old one is dead.
    @team.memberships.find_by!(user: @lou).destroy!
    read "/api/hub/rooms"
    assert_response :forbidden
    HubLink.issue!(@team, by: @owner)
    read "/api/hub/rooms", emails: @owner.email_address
    assert_response :unauthorized
  end

  test "says which team a key opens, before anyone is named" do
    get "/api/hub/team", headers: { "Authorization" => "Bearer #{@key}" }
    assert_equal({ "id" => @team.id, "name" => "Semisto", "maps" => 1 }, json["team"])
    get "/api/hub/team", headers: { "Authorization" => "Bearer thl_no" }
    assert_response :unauthorized
  end

  test "a guest of the map who is not of the team stays in Terranova" do
    guest = make_user("Guest")
    add_member @map, guest, "editor"
    read "/api/hub/rooms", emails: guest.email_address
    assert_response :forbidden
  end

  test "a member writes, answers in a thread and mentions, in their own name" do
    first = say(@owner, "Et la mare ?")
    write "/api/hub/maps/#{@map.id}/messages", { body: "**Plus bas** @#{@owner.display_name}", parent_id: first.id }
    assert_response :created
    message = @map.comments.last
    assert_equal [ @lou, first.id, [ @owner.id ] ], [ message.author, message.parent_id, message.mentioned_user_ids ]
    assert_equal [ message.id, true, true ], json["message"].values_at("id", "canEdit", "canDelete")

    write "/api/hub/maps/#{@map.id}/messages", { body: "Trop tard", parent_id: 0 }
    assert_equal "thread_gone", json["code"]
    write "/api/hub/maps/#{@map.id}/messages", { body: " " }
    assert_equal [ 422, "invalid" ], [ response.status, json["code"] ]

    read "/api/hub/maps/#{@map.id}/messages"
    assert_includes json["people"].pluck("name"), @owner.display_name
    assert json["map"]["files"]
  end

  test "a message sent again is written once" do
    cache, Rails.cache = Rails.cache, ActiveSupport::Cache::MemoryStore.new
    2.times { write "/api/hub/maps/#{@map.id}/messages", { body: "Une fois", key: "abcd-1234" } }
    assert_response :success
    assert_equal @map.comments.sole.id, json["message"]["id"]
    # Refused, it can be sent again once corrected.
    write "/api/hub/maps/#{@map.id}/messages", { body: "", key: "abcd-5678" }
    write "/api/hub/maps/#{@map.id}/messages", { body: "Corrigé", key: "abcd-5678" }
    assert_response :created
  ensure
    Rails.cache = cache
  end

  test "edits and deletes their own messages, applauds the others" do
    theirs = say(@owner, "Et la mare ?")
    mine = say(@lou, "Plus bat")
    write "/api/hub/maps/#{@map.id}/messages/#{mine.id}", { body: "Plus bas" }, verb: :patch
    assert_equal "Plus bas", mine.reload.body
    write "/api/hub/maps/#{@map.id}/messages/#{theirs.id}", { body: "Non" }, verb: :patch
    assert_equal "not_yours", json["code"]
    write "/api/hub/maps/#{@map.id}/messages/#{theirs.id}", {}, verb: :delete
    assert_response :forbidden
    write "/api/hub/maps/#{@map.id}/messages/#{mine.id}", {}, verb: :delete
    assert mine.reload.deleted?

    2.times { write "/api/hub/maps/#{@map.id}/messages/#{theirs.id}/applause", {} }
    assert_equal({ "count" => 1, "mine" => true, "names" => [ "Lou" ] }, json["message"]["applause"])
    write "/api/hub/maps/#{@map.id}/messages/#{theirs.id}/applause", {}, verb: :delete
    assert_equal 0, json["message"]["applause"]["count"]
  end

  test "joins a photo, a document or a voice, without words" do
    path = "/api/hub/maps/#{@map.id}/messages"
    2.times { write path, { file: fixture_file_upload("terrain.jpg", "image/jpeg") } }
    assert_response :created
    assert_equal [ @map.photos.sole ], @map.comments.map(&:map_photo).uniq
    assert_equal "Photo", @map.comments.last.excerpt(80)

    write path, { body: "Le labo", file: fixture_file_upload("rapport_labo.pdf", "application/pdf") }
    document = @map.comments.reload.last.map_document
    assert_equal [ "chat", false, @lou ], [ document.origin, document.in_library, document.uploaded_by ]

    write path, { voice: fixture_file_upload("voice.webm", "audio/webm") }
    assert_equal 2, json["message"]["voice"]["seconds"]
    write path, { voice: fixture_file_upload("terrain.jpg", "audio/webm") }
    assert_equal "invalid", json["code"]
  end

  test "writes nothing where the map's page would refuse it" do
    say(@owner, "Et la mare ?")
    @map.update!(archived_at: Time.current)
    write "/api/hub/maps/#{@map.id}/messages", { file: fixture_file_upload("terrain.jpg", "image/jpeg") }
    assert_includes [ [ 403, "cannot_join" ], [ 404, "not_found" ] ], [ response.status, json["code"] ]
    assert_empty @map.photos

    write "/api/hub/maps/#{maps(:ahinvaux).id}/messages", { body: "Bonjour" }, emails: "nobody@example.org"
    assert_response :forbidden
  end

  private
    def write(path, params, verb: :post, emails: @lou.email_address)
      public_send(verb, path, params:, headers: { "Authorization" => "Bearer #{@key}", "X-Member-Emails" => emails })
    end

    def say(author, body, parent: nil) = Comment.create!(commentable: @map, author:, body:, parent:)

    def read(path, key: @key, emails: @lou.email_address)
      get path, headers: { "Authorization" => "Bearer #{key}", "X-Member-Emails" => emails }
    end
end

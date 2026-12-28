require "test_helper"
require "test_helpers/mcp_test_helper"
require_relative "../test_helpers/collab_test_helper"

# The user's AI reads the map's live discussion, for its members only, with
# what each message points at on the map.
class McpDiscussionTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
    @owner = personal_token(users(:michael))
    @viewer = personal_token(users(:alice))
    @pond = with_feature(@map, layer: "notes", kind: "note_point", name: "Mare du bas")
  end

  test "list_discussion reads the messages with cited elements, pinned spot and pages" do
    first = Comment.create!(commentable: @map, author: users(:alice), body: "Bonjour")
    Comment.create!(commentable: @map, author: users(:michael), body: "La #Mare du bas déborde", feature_ids: [ @pond.id ], location: [ 4.91, 50.35 ])
    Comment.create!(commentable: @pond, author: users(:michael), body: "Pas dans la discussion")

    data, error = call_tool(@owner, "list_discussion", { map_id: @map.id, limit: 1 })
    refute error, data
    message = data["messages"].sole
    assert_equal "La #Mare du bas déborde", message["body"]
    assert_equal [ { "id" => @pond.id, "name" => "Mare du bas", "layer" => "notes", "kind" => "note_point" } ], message["features"]
    assert_equal [ 4.91, 50.35 ], message["location"]
    assert message["mine"]
    assert_match "discussion=Map:#{@map.id}", data["url"]
    assert_includes data["digest_to"], users(:michael).display_name
    assert data["digest_for_you"]

    older, = call_tool(@owner, "list_discussion", { map_id: @map.id, before_id: data["next_before_id"] })
    assert_equal [ first.id ], older["messages"].map { _1["id"] }
    assert_nil older["next_before_id"]

    map, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_equal({ "member" => true, "open" => true, "messages" => 2, "unread" => 1, "pinned" => 1 }, map["discussion"].except("last_message_at"))
  end

  test "a document joined to a message is listed with it and read by the discussion's members only" do
    doc = @map.all_documents.new(uploaded_by: users(:michael), origin: "chat", in_library: false)
    doc.file.attach(io: StringIO.new("Devis : 120 arbres"), filename: "devis.txt", content_type: "text/plain")
    doc.save!
    Comment.create!(commentable: @map, author: users(:michael), body: "Le devis", map_document: doc)

    data, error = call_tool(@owner, "list_discussion", { map_id: @map.id })
    refute error, data
    assert_equal({ "id" => doc.id, "title" => "devis", "in_library" => false }, data["messages"].sole["document"])
    read, error = call_tool(@owner, "get_document", { map_id: @map.id, document_id: doc.id })
    refute error, read
    assert read["in_discussion_only"]
    listed, = call_tool(@owner, "list_documents", { map_id: @map.id })
    assert_not_includes listed["documents"].map { _1["id"] }, doc.id

    _, error = call_tool(@viewer, "get_document", { map_id: @map.id, document_id: doc.id })
    assert error
  end

  test "a viewer outside the discussion cannot read it" do
    Comment.create!(commentable: @map, author: users(:michael), body: "Entre nous")
    data, error = call_tool(@viewer, "list_discussion", { map_id: @map.id })
    assert error
    assert_match "réservée à ses membres", data.to_s
    map, = call_tool(@viewer, "get_map", { map_id: @map.id })
    assert_equal({ "member" => false }, map["discussion"])
  end

  test "get_notifications says what waits in all my discussions, and list_discussion my level" do
    Comment.create!(commentable: @map, author: users(:alice), body: "@Michael tu as vu la mare ?")
    data, error = call_tool(@owner, "get_notifications", {})
    refute error, data
    item = data["unread"].sole
    assert_equal [ @map.id, 1, 1 ], [ item["map_id"], item["unread"], item["mentions"] ]
    assert_match "discussion=Map:#{@map.id}", item["url"]
    assert_equal({ "bell" => true, "email" => true, "phone" => true, "phones" => 0 }, data["channels"])
    assert_equal 10, data["email_delay_minutes"]

    CommentSubscription.set_chat_level(users(:michael), @map, "none")
    data, = call_tool(@owner, "list_discussion", { map_id: @map.id })
    assert_equal "none", data.dig("notifications", "level")
    data, = call_tool(@owner, "get_notifications", {})
    assert_empty data["unread"]
  end

  test "list_channels gives every conversation, and list_discussion reads a team's channel" do
    team = Organization.create_with_admin!(users(:michael), name: "Semisto")
    team.memberships.create!(user: users(:alice), role: "member")
    channel = team.team_channels.create!(name: "Pépinière", created_by: users(:michael), restricted: true)
    channel.set_people!([], by: users(:michael))
    TeamMessage.create!(team_channel: channel, author: users(:michael), body: "Il manque les cormiers")

    data, error = call_tool(@owner, "list_channels", {})
    assert_not error
    assert_equal [ "Général", "Pépinière" ], data["teams"].first["channels"].map { _1["name"] }
    assert_equal [ @map.id ], data["projects"].map { _1["map_id"] }

    data, = call_tool(@owner, "list_discussion", { channel_id: channel.id })
    assert_equal [ "Il manque les cormiers" ], data["messages"].map { _1["body"] }
    _, error = call_tool(@viewer, "list_discussion", { channel_id: channel.id })
    assert error, "a private channel does not exist for the others"
    _, error = call_tool(@owner, "list_discussion", {})
    assert error
  end

  test "the client's channel is read apart, by those who edit the map" do
    guest = ClientGuest.invite!(ClientChannel.for(@map), name: "Claire", email: "claire@example.org", by: users(:michael))
    guest.client_channel.messages.create!(client_guest: guest, body: "La mare déborde")
    data, error = call_tool(@owner, "list_discussion", { map_id: @map.id, with_client: true })
    assert_not error
    assert_equal [ [ "Claire", true, true ] ], data["messages"].map { _1.values_at("author", "by_client", "unread") }
    data, = call_tool(@owner, "list_discussion", { map_id: @map.id })
    assert_empty data["messages"]
    data, = call_tool(@owner, "list_channels", {})
    assert_equal [ 1, [ "Claire" ] ], data["projects"].first["with_client"].values_at("unread", "people")
    data, = call_tool(@owner, "get_notifications", {})
    assert_equal [ @map.id ], data["clients_unread"].map { _1["map_id"] }
    _, error = call_tool(@viewer, "list_discussion", { map_id: @map.id, with_client: true })
    assert error
  end

  test "the team's AI colleague never reads the team's channels" do
    assert_includes Agents::Toolbox::WITHHELD, :channel_id
    assert_includes Agents::Toolbox::WITHHELD, :with_client
    assert_not_includes Agents::Toolbox::NAMES, "list_channels"
  end

  test "an answer in a thread says what it answers" do
    first = Comment.create!(commentable: @map, author: users(:alice), body: "La mare déborde")
    Comment.create!(commentable: @map, author: users(:michael), body: "Depuis hier", parent: first)
    data, = call_tool(@owner, "list_discussion", { map_id: @map.id })
    assert_equal({ "La mare déborde" => nil, "Depuis hier" => first.id }, data["messages"].to_h { [ _1["body"], _1["in_reply_to"] ] })
  end
end

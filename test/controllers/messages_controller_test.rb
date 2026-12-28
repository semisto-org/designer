require "test_helper"
require_relative "../test_helpers/collab_test_helper"
require_relative "../test_helpers/billing_test_helper"

# « Messages »: who has it, what it lists, the team's channels and « À voir
# sur place »; and the free plan without the map's discussion.
class MessagesControllerTest < ActionDispatch::IntegrationTest
  include BillingTestHelper
  include ActionCable::TestHelper

  setup do
    @map = maps(:ahinvaux)
    @michael = users(:michael)
    @chris = add_member(@map, make_user("Chris"), "editor")
    @team = Organization.create_with_admin!(@michael, name: "Semisto")
    @nora = make_user("Nora")
    @team.memberships.create!(user: @nora, role: "member")
  end

  # The plan someone pays for, without going through Stripe.
  def on_plan(users)
    original = User.instance_method(:current_plan_key)
    plans = users.transform_keys(&:id)
    User.define_method(:current_plan_key) { plans.fetch(id, "free") }
    with_billing { yield }
  ensure
    User.define_method(:current_plan_key, original)
  end

  def props = response.parsed_body["props"]
  def open_page(path = "/messages")
    get path, headers: inertia_headers
    assert_response :success
    props
  end

  test "the page lists the team's channels and one conversation per project" do
    Comment.create!(commentable: @map, author: @chris, body: "@Michael la mare est pleine")
    sign_in_as @michael
    page = open_page
    assert page["available"]
    project = page["rooms"]["projects"].first
    assert_equal [ @map.name, 1, 1, true ], project.values_at("name", "unread", "mentions", "open")
    assert project["boundary"].present?
    assert_equal [ "Général" ], page["rooms"]["teams"].first["channels"].map { _1["name"] }

    assert_equal "map:#{@map.id}", open_page("/messages/maps/#{@map.id}")["selected"]
  end

  test "someone else's conversation is not opened" do
    channel = @team.team_channels.create!(name: "Devis", restricted: true, created_by: @michael)
    channel.set_people!([], by: @michael)
    sign_in_as @nora
    get "/messages/channels/#{channel.id}"
    assert_redirected_to "/messages"
    get "/channels/#{channel.id}/messages", as: :json
    assert_response :not_found
    get "/messages/maps/#{@map.id}"
    assert_redirected_to "/messages"
    get "/messages/maps/#{@map.id}/context", as: :json
    assert_response :not_found
    assert_not_includes open_page.to_json, "Devis"
  end

  test "a member creates a channel, writes, edits, applauds and reads" do
    sign_in_as @nora
    post "/teams/#{@team.id}/channels", params: { channel: { name: "Pépinière", restricted: true, member_ids: [ @michael.id ] } }, as: :json
    assert_response :created
    channel = TeamChannel.find(json["id"])
    assert_equal 2, channel.channel_members.count

    post "/channels/#{channel.id}/messages", params: { comment: { body: "Il manque les cormiers, @Michael" } }, as: :json
    assert_response :created
    id = json["id"]
    assert_equal [ "Michael" ], json["mentions"].map { _1["handle"] }
    patch "/channels/#{channel.id}/messages/#{id}", params: { comment: { body: "Il manque deux cormiers" } }, as: :json
    assert json["editedAt"].present?

    sign_in_as @michael
    post "/channels/#{channel.id}/messages/#{id}/applause", as: :json
    assert_equal 1, json["applause"]["count"]
    patch "/channels/#{channel.id}/messages/#{id}", params: { comment: { body: "Non" } }, as: :json
    assert_response :forbidden
    assert_equal 1, Collab::ChatInbox.new(@michael).total
    get "/channels/#{channel.id}/messages", as: :json
    assert_equal [ true, 1 ], [ json["open"], json["comments"].size ]
    assert_equal 0, Collab::ChatInbox.new(@michael).total
    patch "/channels/#{channel.id}/messages/subscribe", params: { level: "none" }, as: :json
    assert_equal "none", CommentSubscription.chat_level(@michael, channel)
  end

  test "who made a channel or an admin changes it; archived, it is read only" do
    channel = @team.team_channels.create!(name: "Visites", created_by: @michael)
    sign_in_as @nora
    patch "/channels/#{channel.id}", params: { channel: { name: "Autre" } }, as: :json
    assert_response :forbidden
    sign_in_as @michael
    patch "/channels/#{channel.id}", params: { channel: { name: "Visites 2027" } }, as: :json
    assert_equal "Visites 2027", channel.reload.name
    post "/channels/#{channel.id}/archive", as: :json
    post "/channels/#{channel.id}/messages", params: { comment: { body: "Encore ?" } }, as: :json
    assert_response :forbidden
    get "/channels/#{channel.id}/messages", as: :json
    assert_response :success
    delete "/channels/#{channel.id}/archive", as: :json
    assert_not channel.reload.archived?
    post "/channels/#{TeamChannel.general_for(@team).id}/archive", as: :json
    assert_response :forbidden
  end

  test "a message becomes one thing to go and see, about the elements it cites" do
    pond = with_feature(@map, layer: "water", kind: "spring", name: "Mare du bas")
    comment = Comment.create!(commentable: @map, author: @chris, body: "La #Mare du bas est-elle pleine ?", feature_ids: [ pond.id ])
    sign_in_as @michael
    2.times { post "/maps/#{@map.id}/comments/#{comment.id}/field_check", as: :json }
    assert_response :created
    assert_equal false, json.dig("fieldCheck", "done")
    task = @map.tasks.find_by(comment:)
    assert_equal [ pond ], task.features.to_a
    assert_equal "À voir sur place", task.task_list.name

    get "/messages/maps/#{@map.id}/context", as: :json
    assert_equal [ comment.id ], json["fieldChecks"].map { _1["commentId"] }
    assert_includes json["citables"].map { _1["label"] }, "Mare du bas"

    # Seen on site: the open tabs learn it, and the message says so.
    stream = MapChatChannel.broadcasting_for(@map)
    assert_broadcasts(stream, 1) { task.update!(completed_at: Time.current) }
    assert_no_broadcasts(stream) { task.update!(notes: "Pleine à ras bord") }
    get "/maps/#{@map.id}/comments", params: { commentable_type: "Map", commentable_id: @map.id }, as: :json
    assert_equal true, json["comments"].find { _1["id"] == comment.id }.dig("fieldCheck", "done")

    @map.memberships.find_by(user: users(:alice)).update!(chat_access: true)
    sign_in_as users(:alice)
    post "/maps/#{@map.id}/comments/#{comment.id}/field_check", as: :json
    assert_response :forbidden
  end

  test "« Général » is called in the reader's own language" do
    channel = TeamChannel.new(general: true, name: "Général")
    assert_equal "Algemeen", I18n.with_locale(:nl) { channel.name }
    assert_equal "Pépinière", I18n.with_locale(:nl) { TeamChannel.new(name: "Pépinière").name }
  end

  test "the free plan has no discussion: nothing to write, what was said stays readable" do
    on_plan({}) do
      sign_in_as @michael
      get "/maps/#{@map.id}", headers: inertia_headers
      assert_equal false, props["map"]["chat"]
      post "/maps/#{@map.id}/comments", params: { comment: { commentable_type: "Map", body: "Allô ?" } }, as: :json
      assert_response :forbidden
      assert_equal "chat_plan", json["code"]

      pond = with_feature(@map)
      post "/maps/#{@map.id}/comments", params: { comment: { commentable_type: "MapFeature", commentable_id: pond.id, body: "Joli" } }, as: :json
      assert_response :created, "a comment on an element stays open"

      old = Comment.create!(commentable: @map, author: @michael, body: "D'avant")
      get "/maps/#{@map.id}", headers: inertia_headers
      assert_equal true, props["map"]["chat"]
      get "/maps/#{@map.id}/comments", params: { commentable_type: "Map", commentable_id: @map.id }, as: :json
      assert_equal [ false, [ "D'avant" ] ], [ json["open"], json["comments"].map { _1["body"] } ]
      patch "/maps/#{@map.id}/comments/#{old.id}", params: { comment: { body: "Changé" } }, as: :json
      assert_response :forbidden
    end
  end

  test "someone on the free plan talks on the paid map they are invited to" do
    on_plan(@michael => "yearly") do
      sign_in_as @chris
      post "/maps/#{@map.id}/comments", params: { comment: { commentable_type: "Map", body: "Me voilà" } }, as: :json
      assert_response :created
      assert_equal false, open_page["available"], "Home has the discussion, not « Messages »"
      get "/messages/maps/#{@map.id}"
      assert_redirected_to "/maps/#{@map.id}?discussion=Map%3A#{@map.id}"
    end
    on_plan(@michael => "atelier") do
      page = open_page
      assert page["available"], "a guest on a Pro map has it"
      assert_equal [ @map.name ], page["rooms"]["projects"].map { _1["name"] }
    end
  end

  test "team channels come with Team only, and stay readable after it" do
    general = TeamChannel.general_for(@team)
    TeamMessage.create!(team_channel: general, author: @michael, body: "Bienvenue")
    @team.update!(billing_user: @michael)
    on_plan(@michael => "bureau") do
      sign_in_as @nora
      assert_equal true, open_page["rooms"]["teams"].first["channelsAllowed"]
      post "/channels/#{general.id}/messages", params: { comment: { body: "Merci" } }, as: :json
      assert_response :created
    end
    on_plan(@michael => "atelier") do
      team = open_page["rooms"]["teams"].first
      assert_equal [ false, false ], [ team["channelsAllowed"], team["channels"].first["open"] ]
      post "/channels/#{general.id}/messages", params: { comment: { body: "Encore" } }, as: :json
      assert_response :forbidden
      post "/teams/#{@team.id}/channels", params: { channel: { name: "Visites" } }, as: :json
      assert_response :forbidden
      get "/channels/#{general.id}/messages", as: :json
      assert_equal 2, json["comments"].size
    end
  end
end

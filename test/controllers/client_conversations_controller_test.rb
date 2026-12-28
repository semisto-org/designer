require "test_helper"
require_relative "../test_helpers/collab_test_helper"
require_relative "../test_helpers/billing_test_helper"
require_relative "../test_helpers/client_channel_test_helper"

# The client's page: no account, their own conversation and nothing else.
class ClientConversationsControllerTest < ActionDispatch::IntegrationTest
  include BillingTestHelper
  include ClientChannelTestHelper

  setup do
    @map = maps(:ahinvaux)
    @guest = invite_client(@map)
    @channel = @guest.client_channel
    @path = "/conversation/#{@guest.token}"
  end

  test "the page shows the conversation, the outline, and nothing of the design" do
    @channel.messages.create!(author: @map.owner, body: "Bienvenue", location: [ 4.9, 50.3 ])
    with_feature(@map, name: "Cormier secret")
    Comment.create!(commentable: @map, author: @map.owner, body: "Entre nous")
    get @path, headers: inertia_headers
    assert_response :success
    assert_equal "noindex, nofollow", response.headers["X-Robots-Tag"]
    page = json["props"]["conversation"]
    assert_equal [ @map.name, @map.owner.display_name, "Claire Dumont", true ], page.values_at("name", "host", "me", "open")
    assert_equal [ [ "Bienvenue", "team", [ 4.9, 50.3 ] ] ], page["messages"].map { _1.values_at("body", "side", "location") }
    assert page["boundary"].present?
    assert_not_includes page.to_json, "Cormier secret"
    assert_not_includes page.to_json, "Entre nous"
    assert_not_includes page.to_json, @map.owner.email_address
    # Opening the link is not reading: mail scanners open it too.
    assert_nil @guest.reload.last_read_at
    post "#{@path}/read"
    assert @guest.reload.last_read_at
  end

  test "the client answers, shows a spot and sends a photo" do
    post "#{@path}/messages", params: { message: { body: "Ici, l'eau reste", lng: 0.1, lat: 45 } }
    assert_response :created
    assert_equal [ "me", nil ], json.values_at("side", "location"), "a spot far from the land is not one"

    lng, lat = @map.boundary.centroid.then { [ _1.x, _1.y ] }
    assert_enqueued_with(job: ChannelNotificationJob) do
      post "#{@path}/messages", params: { message: { body: "", lng:, lat:, file: fixture_file_upload("terrain.jpg", "image/jpeg") } }
    end
    assert_response :created
    photo = @map.photos.find(json["photo"]["id"])
    assert_equal "Photo envoyée par Claire Dumont", photo.caption
    assert_in_delta lng, json["location"].first, 1e-6
    get json["photo"]["thumbUrl"]
    assert_response :redirect

    post "#{@path}/messages", params: { message: { body: "Le même", file: fixture_file_upload("terrain.jpg", "image/jpeg") } }
    assert_equal photo.id, json["photo"]["id"]

    post "#{@path}/messages", params: { message: { body: "L'analyse", file: fixture_file_upload("analyse_sol.pdf", "application/pdf") } }
    document = MapDocument.find(json["document"]["id"])
    assert_equal [ false, "chat" ], [ document.in_library?, document.origin ]
    get json["document"]["url"]
    assert_response :redirect
  end

  test "the client answers a message, and speaks" do
    asked = @channel.messages.create!(author: @map.owner, body: "Où l'eau **reste**-t-elle ?")
    post "#{@path}/messages", params: { message: { parent_id: asked.id, voice: fixture_file_upload("voice.webm", "video/webm") } }
    assert_response :created
    assert_equal({ "id" => asked.id, "author" => @map.owner.display_name, "excerpt" => "Où l'eau reste-t-elle ?" }, json["replyTo"])
    assert_equal [ "", 2 ], [ json["body"], json["voice"]["seconds"] ]
    assert_equal "Message vocal (0:02)", ClientMessage.last.excerpt(80)

    sound = json["voice"]["url"]
    get sound
    assert_response :redirect
    other = invite_client(maps(:ahinvaux), name: "Luc", email: "luc@example.org")
    get sound.sub(@guest.token, other.token)
    assert_response :redirect, "whoever reads the conversation hears it"
    get sound.sub(@guest.token, "a" * 40)
    assert_response :gone

    # The first message goes: the answer stays, and says so.
    asked.soft_delete!
    get "#{@path}/messages"
    assert_equal [ nil, "Message supprimé" ], json["messages"].sole["replyTo"].values_at("id", "excerpt")
    ClientMessage.last.soft_delete!
    get sound
    assert_response :not_found
  end

  test "what is no sound is refused" do
    assert_no_difference "ClientMessage.count" do
      post "#{@path}/messages", params: { message: { voice: fixture_file_upload("terrain.jpg", "image/jpeg") } }
    end
    assert_response :unprocessable_entity
    assert_match "message vocal", json["message"]
  end

  test "only the files of the conversation are served" do
    other = @map.photos.create!(image: fixture_file_upload("terrain.png", "image/png"), source: "web")
    get "#{@path}/photos/#{other.id}"
    assert_response :not_found
    message = @channel.messages.create!(author: @map.owner, body: "La vue", map_photo: other)
    get "#{@path}/photos/#{other.id}"
    assert_response :redirect
    message.soft_delete!
    get "#{@path}/photos/#{other.id}"
    assert_response :not_found
  end

  test "e-mails stop when asked, and a wrong link opens nothing" do
    patch @path, params: { emails: false }, as: :json
    assert_equal false, @guest.reload.emails
    assert_no_enqueued_jobs(only: ClientDeliveryJob) { @channel.messages.create!(author: @map.owner, body: "Tu es là ?") }
    get "/conversation/#{"a" * 40}"
    assert_response :gone
    get "/conversation/#{"a" * 40}/messages"
    assert_response :gone
  end

  test "the page speaks the language they were invited in" do
    @guest.update!(locale: "nl")
    get @path
    assert_select "html[lang=nl]"
    get "#{@path}?lang=fr"
    assert_equal "fr", @guest.reload.locale
  end
end

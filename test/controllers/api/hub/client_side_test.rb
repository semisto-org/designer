require "test_helper"
require_relative "../../../test_helpers/teams_test_helper"
require_relative "../../../test_helpers/billing_test_helper"
require_relative "../../../test_helpers/client_channel_test_helper"

# « Avec le client », read and answered from My Semisto with the rights of here.
class Api::Hub::ClientSideTest < ActionDispatch::IntegrationTest
  include BillingTestHelper
  include ClientChannelTestHelper

  setup do
    @map = maps(:ahinvaux)
    @owner = @map.owner
    @lou = make_user("Lou")
    @team = make_team("Semisto", admin: @owner, members: [ @lou ])
    @map.update!(organization: @team)
    @key = HubLink.issue!(@team, by: @owner)
    @path = "/api/hub/maps/#{@map.id}/client"
    @channel = ClientChannel.for(@map)
  end

  test "lists who reads on the other side, and what waits there, apart from the team's" do
    nora = invite_client(@map, name: "Nora", email: "nora@example.org")
    say nora, "Le pré est sous eau"
    call :get, "/api/hub/rooms"
    room = json["rooms"].sole
    assert_equal [ 0, nil ], room.values_at("unread", "last")
    assert_equal [ [ "Nora" ], true, 1, "http://www.example.com/messages/maps/#{@map.id}/client" ], room["client"].values_at("people", "open", "unread", "url")
    assert_equal [ "Nora", "Le pré est sous eau" ], room["client"]["last"].values_at("author", "body")

    call :get, "#{@path}/messages"
    assert_equal [ [ "Nora", true ] ], json["guests"].map { _1.values_at("name", "emails") }
    refute_includes response.body, "nora@example.org"
    message = json["messages"].sole
    assert_equal [ true, false, false, -nora.id ], [ message["client"], message["byEmail"], message["canEdit"], message.dig("author", "id") ]
    call :post, "#{@path}/read"
    call :get, "/api/hub/rooms"
    assert_equal 0, json["rooms"].sole["client"]["unread"]
  end

  test "writes to the client, and never on the other side" do
    invite_client(@map)
    call :post, "#{@path}/messages", { body: "Bonjour, chaque hiver ?" }
    assert_response :created
    mine = @channel.messages.sole
    assert_equal @lou, mine.author
    assert_empty @map.comments
    # The two sides count apart: an id of one can exist on the other, so asked while the team's is empty.
    call :patch, "/api/hub/maps/#{@map.id}/messages/#{mine.id}", { body: "Non" }
    assert_response :not_found
    call :post, "/api/hub/maps/#{@map.id}/messages", { body: "Entre nous", side: "client" }
    assert_equal [ "Entre nous", 1 ], [ @map.comments.sole.body, @channel.messages.count ]

    call :patch, "#{@path}/messages/#{mine.id}", { body: "Bonjour, tous les hivers ?" }
    assert_equal "Bonjour, tous les hivers ?", json["message"]["body"]
    call :post, "#{@path}/messages/#{mine.id}/applause"
    assert_equal({ "count" => 1, "mine" => true, "names" => [ "Lou" ] }, json["message"]["applause"])
    call :delete, "#{@path}/messages/#{mine.id}/applause"
    assert_equal 0, json["message"]["applause"]["count"]
    call :put, "#{@path}/level", { level: "mentions" }
    assert_equal [ "mentions", "all" ], [ CommentSubscription.chat_level(@lou, @channel), CommentSubscription.chat_level(@lou, @map) ]
  end

  test "taken back within the minute, nothing is e-mailed" do
    invite_client(@map)
    call :post, "#{@path}/messages", { body: "Oups" }
    call :delete, "#{@path}/messages/#{json["message"]["id"]}"
    assert_response :no_content
    assert_empty Clients::Delivery.new(@channel).deliver
  end

  test "joins a file and a voice, handed out by short links" do
    invite_client(@map)
    call :post, "#{@path}/messages", { file: fixture_file_upload("rapport_labo.pdf", "application/pdf"), voice: fixture_file_upload("voice.webm", "audio/webm") }
    assert_response :created
    message = json["message"]
    refute message["voice"].key?("url")
    call :get, "#{@path}/messages/#{message["id"]}/voice"
    get json["url"]
    assert_equal "audio/mp4", response.media_type
    call :get, "#{@path}/messages/#{message["id"]}/document"
    assert_response :success
  end

  test "refuses what the map's page would refuse" do
    call :post, "#{@path}/messages", { body: "Il y a quelqu'un ?" }
    assert_equal [ 422, "no_guest" ], [ response.status, json["code"] ]
    # Without the plan: nothing to see, or read only once something was said.
    with_billing do
      call :get, "#{@path}/messages"
      assert_response :not_found
      say invite_client(@map), "Bonjour"
      call :get, "#{@path}/messages"
      assert_equal false, json["map"]["open"]
      call :post, "#{@path}/messages", { body: "Bonjour" }
      assert_equal [ 403, "closed" ], [ response.status, json["code"] ]
    end
  end

  private
    def say(guest, body) = @channel.messages.create!(client_guest: guest, body:)

    def call(verb, path, params = nil)
      public_send(verb, path, params:, headers: { "Authorization" => "Bearer #{@key}", "X-Member-Emails" => @lou.email_address })
    end
end

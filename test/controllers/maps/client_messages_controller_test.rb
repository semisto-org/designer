require "test_helper"
require_relative "../../test_helpers/collab_test_helper"
require_relative "../../test_helpers/billing_test_helper"
require_relative "../../test_helpers/client_channel_test_helper"

# « Avec le client », the team's side: who reads it, who writes, who is on
# the other side, and what reaches whom.
class Maps::ClientMessagesControllerTest < ActionDispatch::IntegrationTest
  include BillingTestHelper
  include ClientChannelTestHelper
  include ActionCable::TestHelper
  include ActionMailer::TestHelper

  setup do
    @map = maps(:ahinvaux)
    @michael = users(:michael)
    @chris = add_member(@map, make_user("Chris"), "editor")
    @base = "/maps/#{@map.id}/client_messages"
  end

  def write(body, **extra) = post(@base, params: { comment: { body:, **extra } }, as: :json)

  test "an editor invites the client, writes, and the client gets it by e-mail" do
    sign_in_as @chris
    write "Personne ne lit ?"
    assert_response :unprocessable_entity
    assert_equal "no_guest", json["code"]

    post "/maps/#{@map.id}/client_guests", params: { guest: { name: " Claire  Dumont ", email: "Claire@Example.org" } }, as: :json
    assert_response :created
    guest = ClientGuest.find(json["invited"])
    assert_equal [ "Claire Dumont", "claire@example.org", "/conversation/#{guest.token}" ], json["guests"].first.values_at("name", "email", "path")

    assert_emails 1 do
      perform_enqueued_jobs(only: [ ClientDeliveryJob, ActionMailer::MailDeliveryJob ]) { write "Bonjour ! Où l'eau stagne-t-elle ?", lng: 4.9, lat: 50.3 }
    end
    assert_response :created
    assert_equal [ false, [ 4.9, 50.3 ] ], json.values_at("client", "location")
    mail = ActionMailer::Base.deliveries.last
    assert_equal [ "claire@example.org" ], mail.to
    assert_nil mail.bcc
    assert_match "/conversation/#{guest.token}", mail.html_part.body.decoded
    assert_match "n'arriverait pas", CGI.unescapeHTML(mail.html_part.body.decoded)
    # Once only.
    assert_no_emails { perform_enqueued_jobs { ClientDeliveryJob.perform_later(guest.client_channel) } }
  end

  test "answers the client in a thread and speaks; the e-mail says what it answers" do
    guest = invite_client(@map)
    asked = guest.client_channel.messages.create!(client_guest: guest, body: "On garde le vieux pommier ?")
    sign_in_as @chris
    assert_emails 1 do
      perform_enqueued_jobs(only: [ ClientDeliveryJob, ActionMailer::MailDeliveryJob ]) do
        post @base, params: { comment: { parent_id: asked.id, voice: fixture_file_upload("voice.webm", "video/webm") } }
      end
    end
    assert_response :created
    assert_equal [ asked.id, 2 ], [ json["parentId"], json["voice"]["seconds"] ]
    sound = json["voice"]["url"]
    get sound
    assert_response :redirect
    mail = CGI.unescapeHTML(ActionMailer::Base.deliveries.last.html_part.body.decoded)
    assert_match "en réponse à Claire Dumont : « On garde le vieux pommier ? »", mail
    assert_match "Message vocal (0:02)", mail

    # Answered, a deleted message keeps its place.
    asked.soft_delete!
    get @base, as: :json
    assert_equal true, json["threads"]
    assert_equal [ true, nil ], json["comments"].map { _1["deleted"] }

    # Not another project's message, and not for a reader of the map.
    write "Ailleurs", parent_id: 0
    assert_response :unprocessable_entity
    sign_in_as users(:alice)
    get sound
    assert_response :not_found
  end

  test "a first message written with the invitation leaves by e-mail" do
    sign_in_as @chris
    path = "/maps/#{@map.id}/client_guests"
    assert_emails 1 do
      perform_enqueued_jobs(only: [ ClientDeliveryJob, ActionMailer::MailDeliveryJob ]) do
        post path, params: { guest: { name: "Claire", email: "claire@example.org", message: "Bonjour Claire, où l'eau reste-t-elle ?" } }, as: :json
      end
    end
    assert_response :created
    assert_equal @chris, ClientGuest.find(json["invited"]).client_channel.messages.sole.author
    assert_equal [ "claire@example.org" ], ActionMailer::Base.deliveries.last.to

    # Refused words invite nobody.
    assert_no_difference [ "ClientGuest.count", "ClientMessage.count" ] do
      post path, params: { guest: { name: "Luc", email: "luc@example.org", message: "a" * (ClientMessage::MAX_LENGTH + 1) } }, as: :json
    end
    assert_response :unprocessable_entity
    assert json["errors"].key?("body")
  end

  test "readers of the map and strangers do not know it exists" do
    invite_client(@map)
    [ users(:alice), make_user("Zoé") ].each do |user|
      sign_in_as user
      [ @base, "/maps/#{@map.id}/client_guests" ].each do |path|
        get path, as: :json
        assert_includes [ 403, 404 ], response.status
      end
      get "/messages/maps/#{@map.id}/client"
      assert_redirected_to "/messages"
      get "/messages/rooms", as: :json
      assert(json["projects"].all? { _1["client"].nil? })
    end
  end

  test "the client's message rings for the team, and reading it stops the bell" do
    guest = invite_client(@map)
    message = guest.client_channel.messages.create!(client_guest: guest, body: "La mare déborde")
    assert_broadcasts(NotificationsChannel.broadcasting_for(@chris), 1) { ChannelNotificationJob.perform_now(message) }

    sign_in_as @chris
    get "/notifications", as: :json
    assert_equal [ @map.id, 1, "Claire Dumont" ], [ *json["clients"].first.values_at("clientMapId", "unread"), json.dig("clients", 0, "last", "author") ]
    assert_equal 1, json["total"]
    get "/messages/rooms", as: :json
    side = json["projects"].find { _1["id"] == @map.id }["client"]
    assert_equal [ "client:#{@map.id}", true, 1, [ "Claire Dumont" ] ], side.values_at("key", "open", "unread", "people")
    assert_equal 0, json["projects"].find { _1["id"] == @map.id }["unread"]

    get @base, as: :json
    assert_equal [ [ "La mare déborde", true, false ] ], json["comments"].map { _1.values_at("body", "client", "canEdit") }
    assert_not_includes json["members"].map { _1["name"] }, "Claire Dumont"
    assert_equal 0, Collab::ChatInbox.new(@chris).total

    post "#{@base}/#{message.id}/applause", as: :json
    assert json["applause"]["mine"]
    patch "#{@base}/#{message.id}", params: { comment: { body: "Non" } }, as: :json
    assert_response :forbidden
    delete "#{@base}/#{message.id}", as: :json
    assert_response :forbidden
  end

  test "a mention and the digest reach the team by e-mail" do
    guest = invite_client(@map)
    message = guest.client_channel.messages.create!(author: @michael, body: "@Chris tu réponds ?")
    assert_emails(1) { perform_enqueued_jobs(only: ActionMailer::MailDeliveryJob) { Collab::ChannelNotifier.new(message).deliver } }
    assert_match "/messages/maps/#{@map.id}/client", ActionMailer::Base.deliveries.last.html_part.body.decoded
    mail = CommentMailer.client_digest(guest.client_channel, @chris, [ message.id ])
    assert_match @map.name, mail.subject
    assert_match "tu réponds", mail.text_part.body.decoded
  end

  test "taking the client out closes their link and keeps what they wrote" do
    guest = invite_client(@map)
    guest.client_channel.messages.create!(client_guest: guest, body: "Merci")
    old = guest.token
    sign_in_as @chris
    delete "/maps/#{@map.id}/client_guests/#{guest.id}", as: :json
    assert_empty json["guests"]
    get "/conversation/#{old}"
    assert_response :gone
    get @base, as: :json
    assert_equal 1, json["comments"].size
    again = invite_client(@map)
    assert_equal guest.id, again.id
    assert_not_equal old, again.token
  end

  test "only on Pro and Team; what was said stays readable after" do
    guest = invite_client(@map)
    on_plan(@michael => "yearly") do
      sign_in_as @michael
      get @base, as: :json
      assert_response :not_found
    end
    on_plan(@michael => "atelier") do
      sign_in_as @michael
      write "Voici le plan"
      assert_response :created
    end
    on_plan(@michael => "yearly") do
      sign_in_as @michael
      get @base, as: :json
      assert_equal [ false, 1 ], [ json["open"], json["comments"].size ]
      write "Encore"
      assert_response :forbidden
      get "/conversation/#{guest.token}/messages"
      assert_equal [ false, 1 ], [ json["open"], json["messages"].size ]
      post "/conversation/#{guest.token}/messages", params: { message: { body: "Et là ?" } }
      assert_response :forbidden
    end
  end

  test "the sheet's people are suggested, and the map goes with its channel" do
    @map.update!(project: { "who" => { "people" => [ { "name" => "Luc", "email" => "Luc@example.org" }, { "name" => "Claire", "email" => "claire@example.org" }, { "name" => "Sans adresse" } ] } })
    guest = invite_client(@map)
    guest.client_channel.messages.create!(client_guest: guest, body: "Bonjour")
    sign_in_as @michael
    get "/maps/#{@map.id}/client_guests", as: :json
    assert_response :success
    assert_equal [ false, [ { "name" => "Luc", "email" => "luc@example.org" } ] ], json.values_at("replyByEmail", "suggestions")
    guest.client_channel.destroy!
    assert_equal 0, ClientMessage.count
    assert_equal 0, ClientGuest.count
  end
end

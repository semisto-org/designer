require "test_helper"
require_relative "../../test_helpers/teams_test_helper"

# Members of a team linked to My Semisto are warned over there, once.
class Collab::HubAlertTest < ActiveJob::TestCase
  include ActionCable::TestHelper
  include ActionMailer::TestHelper

  URL = "https://hub.exemple.org/api/v1/terranova/alerts".freeze

  setup do
    @map = maps(:ahinvaux)
    @owner = @map.owner
    @lou = make_user("Lou")
    @zoe = make_user("Zoé")
    @team = make_team("Semisto", admin: @owner, members: [ @lou, @zoe ])
    @map.update!(organization: @team)
    HubLink.issue!(@team, by: @owner)
    membership(@lou).seen_in_hub!
    @before = ENV["MY_SEMISTO_URL"]
    ENV["MY_SEMISTO_URL"] = "https://hub.exemple.org"
    clear_enqueued_jobs
  end

  teardown { ENV["MY_SEMISTO_URL"] = @before }

  def membership(user) = @team.memberships.find_by!(user:)
  def say(body) = Comment.create!(commentable: @map, author: @owner, body:)
  def notify(comment, **) = capture_emails { perform_enqueued_jobs(only: ActionMailer::MailDeliveryJob) { Collab::CommentNotifier.new(comment).deliver(**) } }
  def answer(*ids) = stub_request(:post, URL).to_return(status: 200, body: { taken: ids }.to_json)

  test "whoever reads there is warned there only, the others from here" do
    asked = answer(@lou.id)
    comment = say("@Lou et @Zoé, la mare déborde")
    mails = nil
    assert_no_broadcasts(NotificationsChannel.broadcasting_for(@lou)) { mails = notify(comment) }
    assert_equal [ @zoe.email_address ], mails.flat_map(&:to)
    assert_broadcasts(NotificationsChannel.broadcasting_for(@zoe), 1)

    assert_requested(asked.with do |request|
      sent = JSON.parse(request.body)
      at, mark = request.headers["X-Terranova-Signature"].match(/\At=(\d+),v1=(\h+)\z/).captures
      person = sent["people"].sole
      mark == OpenSSL::HMAC.hexdigest("SHA256", @team.hub_link.token_digest, "#{at}.#{request.body}") &&
        person.values_at("id", "email", "mentioned", "phone") == [ @lou.id, @lou.email_address, true, false ] && sent["message"]["id"] == comment.id
    end)
  end

  test "the digest leaves out what was said over there" do
    answer(@lou.id)
    notify(say("Le chemin est tracé"))
    travel 11.minutes do
      assert_equal [ @zoe ], Collab::ChatDigest.new(@map).deliver
    end
  end

  test "while My Semisto does not answer, everyone is warned from here" do
    stub_request(:post, URL).to_timeout
    assert_equal [ @lou.email_address ], notify(say("@Lou regarde")).flat_map(&:to)
    travel(11.minutes) { assert_includes Collab::ChatDigest.new(@map.tap { say("Encore") }).deliver, @lou }
    assert membership(@lou).hub_seen_at
  end

  test "someone it no longer knows is warned from here again" do
    answer
    assert_equal [ @lou.email_address ], notify(say("@Lou regarde")).flat_map(&:to)
    assert_nil membership(@lou).hub_seen_at
  end

  test "the phone that has this app rings from here, and My Semisto is told" do
    PushDevice.register!(@lou, token: "ExponentPushToken[lou]", platform: "ios")
    @lou.update!(chat_notify_push: true)
    asked = answer(@lou.id)
    comment = say("Bonjour")
    assert_enqueued_with(job: ChatPushJob, args: [ comment, [ @lou.id, @zoe.id ].sort ]) { Collab::CommentNotifier.new(comment).deliver }
    assert_requested(asked.with { |request| JSON.parse(request.body)["people"].sole["phone"] })
  end

  test "an edit only hands over the new mentions; no link, no call" do
    asked = answer(@lou.id)
    comment = say("Bonjour @Lou")
    assert_empty notify(comment, only_mentions: [ @lou.id ])
    assert_requested asked, times: 1
    @team.hub_link.destroy!
    @map.reload
    notify(say("Et puis ?"))
    assert_requested asked, times: 1
  end

  test "this site's bell and page keep what is only here" do
    say("Une mare")
    assert_equal [ 0, 1 ], [ Collab::ChatInbox.new(@lou, here: true).total, Collab::ChatInbox.new(@lou).total ]
    assert_equal 1, Collab::ChatInbox.new(@zoe, here: true).total
    assert_empty Collab::Rooms.new(@lou, here: true).projects
    assert_equal [ @map.id ], Collab::Rooms.new(@lou, here: true, with: @map.id).projects.pluck(:id)
    assert_equal "https://hub.exemple.org/app/messagerie", Collab::Rooms.elsewhere_for(@lou)
    assert_nil Collab::Rooms.elsewhere_for(@zoe)

    mine = Map.create!(name: "Mon jardin", owner: @lou, region: @map.region, boundary: @map.boundary)
    Comment.create!(commentable: mine, author: @lou, body: "À moi")
    assert_nil Collab::Rooms.elsewhere_for(@lou), "a map of nobody's hub keeps the page"
    assert_equal [ mine.id ], Collab::Rooms.new(@lou, here: true).projects.pluck(:id)
  end

  test "what a client says is told over there too, and leaves this site's page" do
    asked = answer(@lou.id)
    channel = ClientChannel.for(@map)
    nora = ClientGuest.invite!(channel, name: "Nora", email: "nora@example.org", by: @owner)
    message = channel.messages.create!(client_guest: nora, body: "Le pré est sous eau")
    mails = capture_emails { perform_enqueued_jobs(only: ActionMailer::MailDeliveryJob) { Collab::ChannelNotifier.new(message).deliver } }
    assert_empty mails
    assert_requested(asked.with do |request|
      sent = JSON.parse(request.body)
      sent["side"] == "client" && sent["map"]["id"] == @map.id && sent["people"].pluck("id") == [ @lou.id ] &&
        sent["message"].values_at("id", "author", "from_client") == [ message.id, "Nora", true ]
    end)
    travel(11.minutes) { refute_includes Collab::ChatDigest.new(channel).deliver, @lou }

    assert_equal [ 0, 1 ], [ Collab::ChatInbox.new(@lou, here: true).total, Collab::ChatInbox.new(@lou).total ]
    assert_equal 1, Collab::ChatInbox.new(@zoe, here: true).total
    assert_empty Collab::Rooms.new(@lou, here: true).projects
    assert_equal "https://hub.exemple.org/app/messagerie", Collab::Rooms.elsewhere_for(@lou)
  end

  test "someone the team names to each other in front of a client is warned once" do
    answer(@lou.id)
    channel = ClientChannel.for(@map)
    message = channel.messages.create!(author: @owner, body: "@Lou et @Zoé viendront mardi")
    mails = capture_emails { perform_enqueued_jobs(only: ActionMailer::MailDeliveryJob) { Collab::ChannelNotifier.new(message).deliver } }
    assert_equal [ @zoe.email_address ], mails.flat_map(&:to)
  end
end

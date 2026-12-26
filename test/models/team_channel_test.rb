require "test_helper"
require_relative "../test_helpers/collab_test_helper"
require_relative "../test_helpers/billing_test_helper"

class TeamChannelTest < ActiveJob::TestCase
  include BillingTestHelper
  include ActionCable::TestHelper
  include ActionMailer::TestHelper

  setup do
    @team = Organization.create_with_admin!(users(:michael), name: "Semisto")
    @nora = make_user("Nora")
    @sam = make_user("Sam")
    [ @nora, @sam ].each { |user| @team.memberships.create!(user:, role: "member") }
    @general = TeamChannel.general_for(@team)
  end

  def private_channel(*people, by: @nora)
    @team.team_channels.create!(name: "Devis", restricted: true, created_by: by).tap { |c| c.set_people!(people.map(&:id), by:) }
  end

  test "one « Général » per team, for everyone in it, newcomers included" do
    assert_equal @general, TeamChannel.general_for(@team)
    assert @general.chat_member?(@sam)
    assert_not @general.chat_member?(users(:alice))
    @team.memberships.create!(user: users(:alice), role: "member")
    assert @general.chat_member?(users(:alice))
    assert_not @general.update(archived_at: Time.current)
    assert_not @general.manageable_by?(users(:michael))
  end

  test "a restricted channel is unseen by the others, admins included" do
    channel = private_channel
    assert channel.chat_member?(@nora), "who makes it is always in"
    assert_not channel.chat_member?(users(:michael))
    assert_not_includes TeamChannel.readable_by(users(:michael)), channel
    channel.set_people!([ @sam.id, users(:alice).id ], by: @nora)
    assert_equal [ @nora, @sam ].map(&:id).sort, channel.chat_participants.pluck(:id).sort, "only people of the team"
  end

  test "names: unique among open channels, a private one's is never told" do
    @team.team_channels.create!(name: "#Pépinière")
    assert_equal "Pépinière", TeamChannel.last.name
    assert_not @team.team_channels.new(name: "pépinière").valid?
    private_channel
    assert @team.team_channels.new(name: "Devis").valid?
  end

  test "leaving the team takes the person out of its channels" do
    channel = private_channel(@sam)
    CommentSubscription.set_chat_level(@sam, channel, "all")
    @team.memberships.find_by(user: @sam).destroy!
    assert_not channel.channel_members.exists?(user_id: @sam.id)
    assert_empty CommentSubscription.where(user: @sam)
    @team.memberships.create!(user: @sam, role: "member")
    assert_not channel.chat_member?(@sam), "back in the team, not in the private channel"
  end

  test "channels need the Team plan; without it they are read only" do
    with_billing do
      assert_not @general.reload.chat_open?
      assert_not @team.reload.channels_allowed?
    end
    assert @team.channels_allowed?
  end

  test "a mention is e-mailed at once and everyone's bell rings but the author's" do
    message = nil
    mails = capture_emails do
      perform_enqueued_jobs(only: [ ChannelNotificationJob, ActionMailer::MailDeliveryJob ]) do
        message = TeamMessage.create!(team_channel: @general, author: @nora, body: "@Sam tu viens le 7 ?")
      end
    end
    assert_equal [ @sam.id ], message.mentioned_user_ids
    assert_equal [ [ @sam.email_address ] ], mails.map(&:to)
    assert_includes mails.first.subject, "Général"
    assert_broadcast_on(NotificationsChannel.broadcasting_for(@sam), { type: "chat", channelId: @general.id, commentId: message.id, mention: true })
    assert_no_broadcasts(NotificationsChannel.broadcasting_for(@nora))
    assert @general.reload.chat_digest_at.present?
  end

  test "the digest gathers what is unread, once" do
    TeamMessage.create!(team_channel: @general, author: @nora, body: "Un")
    TeamMessage.create!(team_channel: @general, author: @nora, body: "Deux")
    CommentRead.mark!(@sam, @general)
    mails = capture_emails { perform_enqueued_jobs(only: ActionMailer::MailDeliveryJob) { Collab::ChatDigest.new(@general).deliver } }
    assert_equal [ users(:michael).email_address ], mails.flat_map(&:to)
    assert_includes mails.first.text_part.body.decoded, "Deux"
    assert_no_emails { perform_enqueued_jobs(only: ActionMailer::MailDeliveryJob) { Collab::ChatDigest.new(@general).deliver } }
  end

  test "the inbox counts a channel by my level on it" do
    TeamMessage.create!(team_channel: @general, author: @nora, body: "Bonjour")
    TeamMessage.create!(team_channel: @general, author: @nora, body: "@Sam ?")
    assert_equal [ 2, 1 ], Collab::ChatInbox.new(@sam).channel_items.map { [ _1.unread, _1.mentions ] }.first
    CommentSubscription.set_chat_level(@sam, @general, "mentions")
    inbox = Collab::ChatInbox.new(@sam)
    assert_equal 1, inbox.total
    inbox.mark_all_read!
    assert_equal 0, Collab::ChatInbox.new(@sam).total
  end

  test "two people applaud, one takes it back" do
    message = TeamMessage.create!(team_channel: @general, author: @nora, body: "Fini !")
    message.applaud!(@sam, true)
    message.applaud!(@sam, true)
    message.applaud!(users(:michael), true)
    assert_equal [ @sam.id, users(:michael).id ], message.applauded_by_ids
    message.applaud!(@sam, false)
    assert_equal [ users(:michael).id ], message.applauded_by_ids
  end

  test "answers stay in their channel; the digest says what they answer" do
    first = @general.messages.create!(author: @nora, body: "Qui prend la visite de mardi ?")
    answer = @general.messages.create!(author: @sam, body: "Moi", parent: first)
    assert_equal [ answer ], first.replies.to_a
    other = @team.team_channels.create!(name: "Pépinière", created_by: @nora)
    assert_not other.messages.new(author: @sam, body: "Non", parent: first).valid?

    mail = CommentMailer.channel_digest(@general, users(:michael), [ first.id, answer.id ])
    assert_includes mail.text_part.body.decoded.force_encoding("UTF-8"), "en réponse à #{@nora.display_name} : « Qui prend la visite de mardi ? »"
    assert_includes mail.html_part.body.decoded.force_encoding("UTF-8"), "en réponse à"
  end
end

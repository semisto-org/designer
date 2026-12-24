require "test_helper"
require_relative "../test_helpers/collab_test_helper"

class TeamChannelChannelTest < ActionCable::Channel::TestCase
  test "only the people of the channel listen to it" do
    team = Organization.create_with_admin!(users(:michael), name: "Semisto")
    team.memberships.create!(user: users(:alice), role: "member")
    channel = team.team_channels.create!(name: "Devis", restricted: true, created_by: users(:michael))
    channel.set_people!([], by: users(:michael))

    stub_connection current_user: users(:michael)
    subscribe channel_id: channel.id
    assert_has_stream_for channel

    stub_connection current_user: users(:alice)
    subscribe channel_id: channel.id
    assert subscription.rejected?
  end
end

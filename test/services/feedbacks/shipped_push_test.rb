require "test_helper"

class Feedbacks::ShippedPushTest < ActiveSupport::TestCase
  setup do
    @user = users(:alice)
    @user.update!(chat_notify_push: true, locale: "nl")
    @device = @user.push_devices.create!(token: "ExponentPushToken[alice]", platform: "ios")
    @feedback = @user.feedbacks.create!(message: "Het plan", map: maps(:ahinvaux))
    @feedback.update_columns(status: "done", shipped_at: Time.current, shipped_note: { "fr" => "Le plan descend au 1:20.", "nl" => "Het plan gaat tot 1:20." })
  end

  test "rings the author's phone in their language, a tap opens the map" do
    request = stub_request(:post, Providers::ExpoPush::URL).with { |req|
      message = JSON.parse(req.body).sole
      message["title"] == "Je feedback is online" && message["body"] == "Het plan gaat tot 1:20." &&
        message["data"] == { "type" => "feedback", "feedbackId" => @feedback.id, "mapId" => maps(:ahinvaux).id }
    }.to_return(status: 200, body: { data: [ { status: "ok" } ] }.to_json)
    assert_equal [ @device.token ], Feedbacks::ShippedPush.new(@feedback).deliver
    assert_requested request
  end

  test "stays quiet when the phone may not ring" do
    @user.update!(chat_notify_push: false)
    assert_empty Feedbacks::ShippedPush.new(@feedback).deliver
  end
end

require "test_helper"

class Climate::FrostAlertsTest < ActiveSupport::TestCase
  include ActionMailer::TestHelper
  class FakePush
    attr_reader :sent
    def initialize = @sent = []
    def configured? = true
    def deliver(messages) = (@sent.concat(messages); [])
  end

  setup do
    @map = maps(:ahinvaux)
    @user = users(:alice) # a reader of the map
    @today = Date.new(2026, 12, 8)
    @forecast = { "available" => true, "alerts" => [ { "kind" => "frost", "dates" => [ "2026-12-11", "2026-12-12" ], "minC" => -4.2, "plants" => [], "bringIn" => [ "Citronnier" ] } ] }
  end

  test "someone who asked hears about frost within their days, once per spell" do
    alert = FrostAlert.create!(user: @user, map: @map, days_ahead: 4)
    @user.push_devices.create!(token: "ExponentPushToken[alice]", platform: "ios")
    push = FakePush.new

    sent = Climate::FrostAlerts.new(@map, [ alert ], provider: push, today: @today, forecast: @forecast).deliver
    assert_equal [ alert ], sent
    assert_equal 1, push.sent.size
    assert_match "-4", push.sent.first[:body]
    assert_match "Citronnier", push.sent.first[:body]
    assert_equal Date.new(2026, 12, 11), alert.reload.last_frost_on

    # The next evening, same spell: nothing new.
    assert_empty Climate::FrostAlerts.new(@map, [ alert ], provider: push, today: @today + 1, forecast: @forecast).deliver
  end

  test "too far ahead for the days chosen: not yet" do
    alert = FrostAlert.create!(user: @user, map: @map, days_ahead: 2)
    assert_empty Climate::FrostAlerts.new(@map, [ alert ], provider: FakePush.new, today: @today, forecast: @forecast).deliver
  end

  test "without a phone, the alert goes by e-mail" do
    alert = FrostAlert.create!(user: @user, map: @map, days_ahead: 4)
    assert_enqueued_emails 1 do
      Climate::FrostAlerts.new(@map, [ alert ], provider: FakePush.new, today: @today, forecast: @forecast).deliver
    end
  end

  test "only people of the map can ask" do
    assert_not FrostAlert.new(user: users(:bob), map: @map).valid?
  end
end

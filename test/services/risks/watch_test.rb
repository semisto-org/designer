require "test_helper"

class Risks::WatchTest < ActiveSupport::TestCase
  include ActionMailer::TestHelper

  class FakePush
    attr_reader :sent
    def initialize(configured) = (@configured = configured) && (@sent = [])
    def configured? = @configured
    def deliver(messages) = (@sent.concat(messages) && [])
  end

  setup do
    @map = maps(:ahinvaux)
    @push = FakePush.new(false)
  end

  def pond(name)
    @map.features.create!(layer: "water", kind: "pond", name:,
                          geometry: { "type" => "Polygon", "coordinates" => [ [ [ 4.908, 50.341 ], [ 4.9081, 50.341 ], [ 4.9081, 50.3411 ], [ 4.908, 50.341 ] ] ] })
  end

  test "the first reading tells nobody, a new risk then goes to the designer by e-mail, once" do
    pond("Mare")
    assert_no_enqueued_emails { assert_empty Risks::Watch.new(@map, provider: @push).check }
    assert_includes @map.reload.risk_keys, "rain:#{@map.features.find_by(name: 'Mare').id}"

    second = pond("Deuxième mare")
    fresh = nil
    assert_enqueued_emails(1) { fresh = Risks::Watch.new(@map, provider: @push).check }
    assert_equal [ "rain:#{second.id}" ], fresh.map(&:key)
    assert_no_enqueued_emails { Risks::Watch.new(@map, provider: @push).check }
  end

  test "to the phone when the designer has one" do
    @map.update_columns(risk_keys: [])
    @map.owner.push_devices.create!(token: "ExponentPushToken[abc]", platform: "ios")
    push = FakePush.new(true)
    pond("Mare")
    assert_no_enqueued_emails { Risks::Watch.new(@map, provider: push).check }
    assert_equal "risks", push.sent.sole[:data][:type]
    assert_match "Mare", push.sent.sole[:body]
  end

  test "each night, only the maps drawn since their last reading" do
    pond("Mare")
    @map.update_columns(risk_keys: [], risks_checked_at: 1.hour.from_now)
    assert_equal 0, Risks::Watch.check_all(provider: @push)
    @map.update_columns(risks_checked_at: 1.day.ago)
    assert_operator Risks::Watch.check_all(provider: @push), :>=, 1
    assert @map.reload.risks_checked_at > 1.minute.ago
  end

  test "the e-mail lists the risks with what to do" do
    item = { key: "rain:1", title: "Mare sans trop-plein", why: "Pourquoi", todo: "Pose un déversoir" }
    mail = RiskMailer.new_risks(@map.owner, @map, [ item ])
    assert_match "Mare sans trop-plein", mail.text_part.body.to_s
    assert_match "panel=risks", mail.html_part.body.to_s
  end
end

# A project with a client channel: the map of the fixtures on a Pro plan.
module ClientChannelTestHelper
  # The plan someone pays for, without going through Stripe.
  def on_plan(users)
    original = User.instance_method(:current_plan_key)
    plans = users.transform_keys(&:id)
    User.define_method(:current_plan_key) { plans.fetch(id, "free") }
    with_billing { yield }
  ensure
    User.define_method(:current_plan_key, original)
  end

  def invite_client(map, name: "Claire Dumont", email: "claire@example.org", locale: "fr")
    ClientGuest.invite!(ClientChannel.for(map), name:, email:, by: map.owner, locale:)
  end

  INBOUND_ENV = {
    "INBOUND_MAIL_DOMAIN" => "reponse.example.org", "INBOUND_MAIL_BUCKET" => "inbound", "INBOUND_MAIL_SNS_TOPIC_ARN" => "arn:aws:sns:eu-west-1:1:inbound",
    "INBOUND_MAIL_ACCESS_KEY_ID" => "key", "INBOUND_MAIL_SECRET_ACCESS_KEY" => "secret"
  }.freeze

  def with_inbound_mail
    before = INBOUND_ENV.keys.index_with { ENV[_1] }
    ENV.update(INBOUND_ENV)
    yield
  ensure
    before.each { |key, value| ENV[key] = value }
  end
end

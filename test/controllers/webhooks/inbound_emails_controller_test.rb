require "test_helper"
require_relative "../../test_helpers/client_channel_test_helper"

class Webhooks::InboundEmailsControllerTest < ActionDispatch::IntegrationTest
  include ClientChannelTestHelper

  Verifier = Data.define(:answer) { def authentic?(_payload) = answer }

  teardown { Webhooks::InboundEmailsController.verifier = nil }

  def announce(topic: ClientChannelTestHelper::INBOUND_ENV["INBOUND_MAIL_SNS_TOPIC_ARN"], signed: true, virus: "PASS", bucket: "inbound")
    Webhooks::InboundEmailsController.verifier = Verifier.new(signed)
    note = { notificationType: "Received", receipt: { recipients: [ "reply+abc@reponse.example.org" ], spamVerdict: { status: "PASS" }, virusVerdict: { status: virus }, action: { type: "S3", bucketName: bucket, objectKey: "mail/1" } } }
    post "/webhooks/inbound_emails", params: { Type: "Notification", TopicArn: topic, Message: note.to_json }.to_json, headers: { "Content-Type" => "text/plain" }
  end

  test "a signed note of our topic books the job" do
    with_inbound_mail do
      assert_enqueued_with(job: ClientReplyJob, args: [ "mail/1", [ "reply+abc@reponse.example.org" ] ]) { announce }
      assert_response :ok
      assert_no_enqueued_jobs do
        announce(virus: "FAIL")
        announce(bucket: "elsewhere")
        announce(signed: false)
        assert_response :forbidden
        announce(topic: "arn:aws:sns:eu-west-1:2:theirs")
        assert_response :forbidden
      end
    end
  end

  test "closed without its settings, and it only confirms with Amazon" do
    announce
    assert_response :service_unavailable
    with_inbound_mail do
      Webhooks::InboundEmailsController.verifier = Verifier.new(true)
      confirm = ->(url) { post "/webhooks/inbound_emails", params: { Type: "SubscriptionConfirmation", TopicArn: ENV["INBOUND_MAIL_SNS_TOPIC_ARN"], SubscribeURL: url }.to_json }
      confirm.("https://evil.example.org/x")
      amazon = stub_request(:get, "https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription").to_return(status: 200)
      confirm.("https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription")
      assert_requested amazon
    end
  end
end

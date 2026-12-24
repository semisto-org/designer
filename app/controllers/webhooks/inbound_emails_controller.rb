module Webhooks
  # POST /webhooks/inbound_emails — Amazon SNS says SES received an e-mail for
  # our inbound domain (an answer of a project's client). Two checks before
  # anything is read: Amazon's signature, and the topic, which must be ours
  # (any AWS account can sign from its own). Only the bucket and the key named
  # by our settings are ever read. 200 once the job is booked.
  class InboundEmailsController < ActionController::API
    SUBSCRIBE_HOST = /\Asns\.[a-z0-9-]+\.amazonaws\.com\z/

    class << self
      attr_writer :verifier

      def verifier
        require "aws-sdk-sns"
        @verifier ||= Aws::SNS::MessageVerifier.new
      end
    end

    def create
      return head :service_unavailable unless Clients::ReplyAddress.configured?
      payload = request.raw_post
      message = JSON.parse(payload)
      return head :forbidden unless our_topic?(message) && self.class.verifier.authentic?(payload)

      case message["Type"]
      when "SubscriptionConfirmation" then confirm(message["SubscribeURL"])
      when "Notification" then receive(JSON.parse(message["Message"]))
      end
      head :ok
    rescue JSON::ParserError
      head :bad_request
    end

    private
      def our_topic?(message)
        message.is_a?(Hash) && ActiveSupport::SecurityUtils.secure_compare(ENV["INBOUND_MAIL_SNS_TOPIC_ARN"], message["TopicArn"].to_s)
      end

      def receive(notification)
        receipt = notification["receipt"] || {}
        action = receipt["action"] || {}
        return unless notification["notificationType"] == "Received" && action["bucketName"] == ENV["INBOUND_MAIL_BUCKET"] && action["objectKey"].present?
        return if %w[spamVerdict virusVerdict].any? { |verdict| receipt.dig(verdict, "status") == "FAIL" }
        ClientReplyJob.perform_later(action["objectKey"], Array(receipt["recipients"]).map(&:to_s))
      end

      # The confirmation link can only lead to Amazon.
      def confirm(url)
        uri = URI.parse(url.to_s)
        return Rails.logger.warn("[inbound emails] unexpected SubscribeURL") unless uri.is_a?(URI::HTTPS) && uri.host.to_s.match?(SUBSCRIBE_HOST)
        Faraday.new(request: { open_timeout: 5, timeout: 10 }).get(uri.to_s)
      end
  end
end

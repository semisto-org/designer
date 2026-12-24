module Providers
  # The bucket where Amazon SES keeps the e-mails it received for us (the
  # answers of a project's clients, Clients::ReceiveReply). Its own account
  # and region: SES receives in a few regions only, far from where the app's
  # files are.
  #
  # ENV: INBOUND_MAIL_BUCKET, INBOUND_MAIL_REGION (default eu-west-1),
  #      INBOUND_MAIL_ACCESS_KEY_ID, INBOUND_MAIL_SECRET_ACCESS_KEY (allowed
  #      to read and delete in that bucket, nothing else).
  class InboundMail
    class Unavailable < StandardError; end

    def initialize(client: nil)
      @client = client
    end

    def bucket = ENV["INBOUND_MAIL_BUCKET"]

    # The raw source of a message, nil once it is gone.
    def read(key)
      client.get_object(bucket:, key:).body.read
    rescue Aws::S3::Errors::NoSuchKey
      nil
    rescue Aws::S3::Errors::ServiceError, Seahorse::Client::NetworkingError => error
      raise Unavailable, error.message
    end

    # Read and filed: the copy has no reason to stay.
    def delete(key)
      client.delete_object(bucket:, key:)
    rescue Aws::S3::Errors::ServiceError, Seahorse::Client::NetworkingError => error
      Rails.logger.warn("[inbound mail] #{key} not deleted: #{error.message}")
    end

    private
      def client
        require "aws-sdk-s3"
        @client ||= Aws::S3::Client.new(
          region: ENV["INBOUND_MAIL_REGION"].presence || "eu-west-1",
          access_key_id: ENV["INBOUND_MAIL_ACCESS_KEY_ID"], secret_access_key: ENV["INBOUND_MAIL_SECRET_ACCESS_KEY"]
        )
      end
  end
end

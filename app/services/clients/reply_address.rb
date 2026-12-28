module Clients
  # Where a guest's e-mail answers go: reply+<their key>@<our inbound domain>.
  # Amazon SES receives that domain's mail, keeps each message in a private
  # bucket and announces it (Webhooks::InboundEmailsController). Without the
  # INBOUND_MAIL_* variables there is no such address, and no e-mail or page
  # says one can answer by e-mail (docs/deployment.md).
  module ReplyAddress
    PREFIX = "reply+"
    VARIABLES = %w[INBOUND_MAIL_DOMAIN INBOUND_MAIL_BUCKET INBOUND_MAIL_SNS_TOPIC_ARN INBOUND_MAIL_ACCESS_KEY_ID INBOUND_MAIL_SECRET_ACCESS_KEY].freeze

    module_function

    def configured? = VARIABLES.all? { |name| ENV[name].present? }

    def for(guest)
      "#{PREFIX}#{guest.reply_key}@#{ENV["INBOUND_MAIL_DOMAIN"]}" if configured?
    end

    # The guest one of these addresses belongs to, taken out or not.
    def guest(addresses)
      keys = Array(addresses).filter_map do |address|
        local, domain = address.to_s.strip.downcase.split("@", 2)
        local.delete_prefix(PREFIX) if domain == ENV["INBOUND_MAIL_DOMAIN"].to_s.downcase && local.start_with?(PREFIX)
      end
      ClientGuest.find_by(reply_key: keys) if keys.any?
    end
  end
end

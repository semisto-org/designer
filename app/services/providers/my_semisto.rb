module Providers
  # My Semisto, the app of Semisto's hubs: told of what is said on the maps of
  # a team linked to it (HubLink), so that it warns its own members.
  #
  #   taken = Providers::MySemisto.new.alert(link, payload)   # ids it warns
  #
  # Signed with the digest of the link's key, which both apps can work out:
  # `X-Terranova-Signature: t=<seconds>,v1=<HMAC-SHA256 of "t.body">`.
  #
  # ENV: MY_SEMISTO_URL (default https://my.semisto.org, in production only).
  # Raises Unavailable when it does not answer as expected.
  class MySemisto
    class Unavailable < StandardError; end

    PATH = "/api/v1/terranova/alerts".freeze
    OPEN_TIMEOUT = 3
    TIMEOUT = 8

    def self.url = (ENV["MY_SEMISTO_URL"].presence || ("https://my.semisto.org" if Rails.env.production?))&.chomp("/")
    def self.messages_url = url && "#{url}/app/messagerie"

    def initialize(connection: nil)
      @connection = connection
    end

    def alert(link, payload)
      raise Unavailable, "MY_SEMISTO_URL is not set" unless self.class.url
      body = payload.to_json
      response = connection.post("#{self.class.url}#{PATH}", body, "Content-Type" => "application/json", "Accept" => "application/json", "X-Terranova-Signature" => signature(link, body))
      raise Unavailable, "My Semisto answered HTTP #{response.status}" unless response.status == 200
      Array(JSON.parse(response.body.to_s).fetch("taken")).map(&:to_i)
    rescue Faraday::Error, JSON::ParserError, KeyError, TypeError, NoMethodError => error
      raise Unavailable, "My Semisto unreachable (#{error.class})"
    end

    private
      def signature(link, body)
        at = Time.current.to_i
        "t=#{at},v1=#{OpenSSL::HMAC.hexdigest("SHA256", link.token_digest, "#{at}.#{body}")}"
      end

      def connection = @connection ||= Faraday.new(request: { open_timeout: OPEN_TIMEOUT, timeout: TIMEOUT })
  end
end

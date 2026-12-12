module Providers
  # The commits of Terranova's public repository on GitHub, read to learn
  # what a deploy brought (Feedbacks::ReleaseWatch): the messages of the
  # commits between two deployed ones, and the description of a pull
  # request. Read only.
  #
  #   github = Providers::GithubCommits.new
  #   github.messages_between("abc123", "def456")  # => [{ sha:, message: }, …]
  #   github.messages_between(nil, "def456")       # the deployed commit alone
  #   github.pull_body(582)                        # => "…" or nil
  #
  # ENV:
  # - GITHUB_REPOSITORY: owner/name, semisto-org/designer by default;
  # - GITHUB_TOKEN: optional (the repository is public), raises the limit
  #   of 60 requests an hour;
  # - FEEDBACK_RELEASES: « off » turns the reading off.
  #
  # A timeout or a bad answer raises Unavailable: the watch tries again on
  # its next run.
  class GithubCommits
    class Unavailable < StandardError; end

    API = "https://api.github.com".freeze
    DEFAULT_REPOSITORY = "semisto-org/designer".freeze
    OPEN_TIMEOUT = 5
    TIMEOUT = 15

    def self.configured? = ENV["FEEDBACK_RELEASES"].to_s.downcase != "off"

    def configured? = self.class.configured?

    def repository = ENV["GITHUB_REPOSITORY"].presence || DEFAULT_REPOSITORY

    def commit_url(sha) = "https://github.com/#{repository}/commit/#{sha}"

    def messages_between(base, head)
      if base.present?
        commits = get("compare/#{escape(base)}...#{escape(head)}")["commits"]
        Array(commits).map { |commit| { sha: commit["sha"], message: commit.dig("commit", "message").to_s } }
      else
        commit = get("commits/#{escape(head)}")
        [ { sha: commit["sha"], message: commit.dig("commit", "message").to_s } ]
      end
    end

    def pull_body(number)
      get("pulls/#{Integer(number)}")["body"].presence
    rescue Unavailable => error
      raise unless error.message.include?("HTTP 404")
      nil
    end

    private
      def escape(ref) = ERB::Util.url_encode(ref.to_s)

      def get(path)
        response = connection.get("#{API}/repos/#{repository}/#{path}")
        raise Unavailable, "GitHub answered HTTP #{response.status} for #{path}" unless response.success?
        JSON.parse(response.body.to_s)
      rescue JSON::ParserError
        raise Unavailable, "GitHub sent an unreadable answer for #{path}"
      rescue Faraday::Error => error
        raise Unavailable, "GitHub unreachable (#{error.class})"
      end

      def connection
        headers = { "Accept" => "application/vnd.github+json", "User-Agent" => "semisto-terranova", "X-GitHub-Api-Version" => "2022-11-28" }
        headers["Authorization"] = "Bearer #{ENV['GITHUB_TOKEN']}" if ENV["GITHUB_TOKEN"].present?
        Faraday.new(headers:, request: { open_timeout: OPEN_TIMEOUT, timeout: TIMEOUT })
      end
  end
end

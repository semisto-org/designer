module Feedbacks
  # Every few minutes (config/recurring.yml): when production runs a commit
  # it has not read yet (SOURCE_COMMIT, set by Coolify), read the commits
  # since the previous deploy on GitHub, and the description of their pull
  # requests, for the lines that name a feedback (ReleaseLines). Each one
  # named goes « En ligne » and its author hears it (Feedback#ship!): the
  # bell, an e-mail, the phone, with a link to go and try it.
  #
  # A feedback already shipped is not told twice. When GitHub cannot be
  # read, nothing is remembered and the next run tries again.
  class ReleaseWatch
    SQUASH_TITLE = /\(#(\d+)\)\s*\z/

    def self.run(commit: ENV["SOURCE_COMMIT"], github: Providers::GithubCommits.new)
      new(commit:, github:).run
    end

    def initialize(commit:, github:)
      @commit = commit.to_s.strip
      @github = github
    end

    # The feedback shipped by this run (an empty list when there is nothing new).
    def run
      return [] if @commit.blank? || !@github.configured?
      return [] if Deployment.checked.exists?(commit: @commit)

      previous = Deployment.checked.order(:checked_at, :id).last&.commit
      groups = texts(previous).map { |text| ReleaseLines.parse(text) }.select(&:any?)
      shipped = ship(groups)
      Deployment.find_or_initialize_by(commit: @commit).update!(previous_commit: previous, feedback_ids: shipped.map(&:id), checked_at: Time.current)
      shipped
    rescue Providers::GithubCommits::Unavailable => error
      Rails.logger.warn("[feedback releases] #{error.message}")
      []
    rescue ActiveRecord::RecordNotUnique
      []
    end

    private
      # Each commit's message, followed by the description of its pull
      # request (a squash merge ends its title with « (#582) »): the ids may
      # be in one and the sentences in the other.
      def texts(previous)
        @github.messages_between(previous, @commit).map do |commit|
          number = commit[:message].lines.first.to_s[SQUASH_TITLE, 1]
          [ commit[:message], number && @github.pull_body(number.to_i) ].compact.join("\n\n")
        end
      end

      # A feedback named in a commit and in its pull request takes the
      # sentences wherever they are written.
      def ship(groups)
        notes = Hash.new { |hash, id| hash[id] = {} }
        groups.each { |group| group.notes.each { |id, note| notes[id] = note.merge(notes[id]) } }
        Feedback.where(id: notes.keys, shipped_at: nil).includes(:user, :map).order(:id).select do |feedback|
          feedback.ship!(note: notes[feedback.id], commit: @commit)
        end
      end
  end
end

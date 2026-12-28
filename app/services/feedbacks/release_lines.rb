module Feedbacks
  # The lines of a commit message or a pull request description that say
  # which « Un retour ? » it answers, and in a sentence what changed for the
  # person, in French and in Dutch:
  #
  #   Feedback: 123, #456
  #   Feedback-fr: Le plan à l'échelle descend maintenant au 1:20.
  #   Feedback-nl: Het plan op schaal gaat nu tot 1:20.
  #
  # The keys forgive case, a list bullet and « Retour » for « Feedback ».
  # A sentence goes to the feedback named just above it (every one of them
  # when several are named in a row), so a text that answers two feedbacks
  # tells each author what changed for them. Sentences written before any id
  # go to the first feedback named.
  class ReleaseLines
    KEY = /^[ \t]*(?:[-*][ \t]+)?(?:feedback|retour)(?:-(fr|nl))?[ \t]*:[ \t]*(.+?)[ \t]*$/i
    # Only numbers on the line: « Feedback: 3 points from Eric » is prose.
    IDS = /\A(?:#?\d+[ \t]*[,;]?[ \t]*)+\z/
    NOTE_MAX = 300

    # `notes`: feedback id => { "fr" => sentence, "nl" => sentence }.
    Result = Data.define(:notes) do
      def ids = notes.keys
      def any? = notes.any?
    end

    def self.parse(text)
      notes = {}
      named = []
      early = {}
      told = false
      text.to_s.scan(KEY) do |locale, value|
        if locale
          told = true
          targets = named.any? ? named.map { notes[_1] } : [ early ]
          targets.each { |note| note[locale.downcase] ||= value.first(NOTE_MAX) }
        elsif value.match?(IDS)
          ids = value.scan(/#?(\d+)/).flatten.map(&:to_i).select(&:positive?)
          named = [] if told
          told = false
          named |= ids
          ids.each { notes[_1] ||= {} }
        end
      end
      first = notes.keys.first
      notes[first] = early.merge(notes[first]) if first
      Result.new(notes:)
    end
  end
end

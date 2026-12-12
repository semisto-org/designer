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
  # The sentences, when present, go to every feedback the text names.
  class ReleaseLines
    KEY = /^[ \t]*(?:[-*][ \t]+)?(?:feedback|retour)(?:-(fr|nl))?[ \t]*:[ \t]*(.+?)[ \t]*$/i
    # Only numbers on the line: « Feedback: 3 points from Eric » is prose.
    IDS = /\A(?:#?\d+[ \t]*[,;]?[ \t]*)+\z/
    NOTE_MAX = 300

    Result = Data.define(:ids, :note) do
      def any? = ids.any?
    end

    def self.parse(text)
      ids = []
      note = {}
      text.to_s.scan(KEY) do |locale, value|
        if locale
          note[locale.downcase] ||= value.first(NOTE_MAX)
        elsif value.match?(IDS)
          ids.concat(value.scan(/#?(\d+)/).flatten.map(&:to_i))
        end
      end
      Result.new(ids: ids.uniq.select(&:positive?), note:)
    end
  end
end

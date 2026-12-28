module Clients
  # What someone typed in an e-mail answer, without the message they answer
  # and their signature. Mail programs quote each in their own way: the line
  # we print above our messages is the surest cut, then the usual openings
  # of a quote in the languages of our users.
  module ReplyText
    # « Le jeu. 24 déc. 2026 à 10:12, Semisto Terranova <…> a écrit : », on
    # one line or two.
    QUOTE_OPENINGS = [
      /^(Le|Am|Op|On|El|Il)\b.{0,300}?(a écrit|schrieb|schreef|heeft .{0,120}?geschreven|wrote|escribió|ha scritto)\b[^:]{0,150}:\s*$/m,
      /^\s*-{2,}\s*(Message d'origine|Message original|Original Message|Oorspronkelijk bericht|Message transféré|Forwarded message)\b/i,
      /^\s*_{10,}\s*$/,
      /^\*?(De|Van|From)\s?:\*?\s.+\n\*?(Envoyé|Date|Verzonden|Datum|Sent)\b/
    ].freeze
    SIGNATURES = [ /^-- ?$/, /^(Envoyé de mon|Envoyé depuis|Verstuurd vanaf|Verzonden vanaf|Sent from my|Get Outlook for|Télécharger Outlook|Outlook voor)\b.*/ ].freeze

    module_function

    def extract(text)
      text = text.to_s.gsub("\r\n", "\n").tr("\u00a0", " ")
      cuts = (markers + QUOTE_OPENINGS).filter_map { |pattern| text.index(pattern) }
      text = text[0...cuts.min] if cuts.any?
      SIGNATURES.each { |pattern| (at = text.index(pattern)) && text = text[0...at] }
      text.lines.reject { |line| line.start_with?(">") }.join.gsub(/\n{3,}/, "\n\n").strip
    end

    # « Réponds au-dessus de cette ligne », in every language we write in.
    def markers
      I18n.available_locales.map { |locale| /^.*#{Regexp.escape(I18n.t("client_mailer.messages.reply_above", locale:))}/ }
    end
  end
end

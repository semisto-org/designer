module Collab
  # The formatting of a message, read on the server for what leaves it as
  # words: e-mails (`html`) and one-line excerpts (`plain`). Same signs as the
  # website and the phone app (app/frontend/collab/chat/format.ts), checked on
  # the same cases (test/fixtures/files/message_format_cases.json).
  module MessageFormat
    SIGNS = { "**" => :strong, "~~" => :s, "`" => :code, "*" => :em, "_" => :em }.freeze
    WORD = /[[:alpha:][:digit:]_]/
    LINK = %r{\Ghttps?://[^\s<>"']+}i
    BULLET = /\A {0,3}[-*•] +(\S.*)\z/
    NUMBER = /\A {0,3}(\d{1,3})[.)] +(\S.*)\z/
    QUOTE = /\A> ?(.*)\z/

    Block = Data.define(:kind, :parts, :start)

    module_function

    # Safe HTML. The block, when given, renders each stretch of text (to mark
    # the @mentions, say) and must return safe HTML.
    def html(body, &leaf)
      leaf ||= ->(text) { ERB::Util.html_escape(text) }
      blocks(body).map do |block|
        case block.kind
        when :text then "<p>#{inline(block.parts.first, &leaf)}</p>"
        when :quote then "<blockquote>#{inline(block.parts.first, &leaf)}</blockquote>"
        else
          tag = block.kind == :bullets ? "ul" : "ol"
          first = %( start="#{block.start}") if block.start.to_i > 1
          "<#{tag}#{first}>#{block.parts.map { |item| "<li>#{inline(item, &leaf)}</li>" }.join}</#{tag}>"
        end
      end.join.html_safe
    end

    # The words without the signs, lists keeping theirs.
    def plain(body)
      blocks(body).map do |block|
        block.parts.each_with_index.map do |part, index|
          sign = { bullets: "- ", numbers: "#{block.start.to_i + index}. " }[block.kind]
          "#{sign}#{spans(part).map(&:first).join}"
        end.join("\n")
      end.join("\n")
    end

    # One line, for a list, the bell or a phone.
    def excerpt(body, length) = plain(body).squish.truncate(length)

    def inline(text, &leaf)
      spans(text).map do |words, marks|
        marks.reverse.inject(leaf.call(words).to_s.gsub("\n", "<br>")) { |inner, tag| "<#{tag}>#{inner}</#{tag}>" }
      end.join
    end

    def blocks(body)
      found = []
      lines = []
      kind = :text
      flush = lambda do
        text = lines.join("\n").sub(/\A(?:[ \t]*\n)+/, "").sub(/\s+\z/, "")
        found << Block.new(kind:, parts: [ text ], start: nil) unless text.empty?
        lines = []
      end
      body.to_s.split("\n", -1).each do |line|
        if (item = BULLET.match(line) || NUMBER.match(line))
          list = item.size == 2 ? :bullets : :numbers
          open = lines.empty? && found.last&.kind == list
          flush.call
          if open then found.last.parts << item[-1]
          else found << Block.new(kind: list, parts: [ item[-1] ], start: (item[1].to_i if list == :numbers))
          end
        else
          quote = QUOTE.match(line)
          wanted = quote ? :quote : :text
          flush.call if wanted != kind
          kind = wanted
          lines << (quote ? quote[1] : line)
        end
      end
      flush.call
      found
    end

    # [[text, [marks]], …]
    def spans(text, marks = [])
      found = []
      plain = +""
      at = 0
      # Characters rather than a string: reading one in the middle of accented text is not free.
      chars = text.chars
      # A sign that does not close before the end of its line does not for a later one either: looked for once.
      unclosed = {}
      while at < chars.length
        if "hH".include?(chars[at]) && (link = text.match(LINK, at))
          words = link[0].sub(/[*_~`]+\z/, "")
          plain << words
          at += words.length
          next
        end
        sign, stop = opening(chars, at, marks, unclosed)
        if sign
          found << [ plain, marks ] unless plain.empty?
          plain = +""
          mark = SIGNS[sign]
          inner = chars[(at + sign.length)...stop].join
          found.concat(mark == :code ? [ [ inner, marks + [ mark ] ] ] : spans(inner, marks + [ mark ]))
          at = stop + sign.length
        else
          plain << chars[at]
          at += 1
        end
      end
      found << [ plain, marks ] unless plain.empty?
      found
    end

    def opening(text, at, marks, unclosed)
      return unless "*_~`".include?(text[at])
      return if at.positive? && text[at - 1].match?(WORD)
      SIGNS.each do |sign, mark|
        next if marks.include?(mark) || !sign_at?(text, sign, at)
        from = at + sign.length
        following = text[from]
        next if following.nil? || following.match?(/\s/)
        next if following == sign[0] && (sign != "**" || text[from + 1] == "*")
        next if from < unclosed.fetch(sign, 0)
        stop = closing(text, sign, from)
        return [ sign, stop ] if stop
        unclosed[sign] = text[from..].index("\n")&.+(from) || text.length
      end
      nil
    end

    def closing(text, sign, from)
      at = from + 1
      while at <= text.length - sign.length
        return if text[at] == "\n"
        if sign_at?(text, sign, at)
          at += 1 while sign_at?(text, sign, at + 1)
          after = text[at + sign.length]
          blocked = (sign == "*" && text[at - 1] == "*") || text[at - 1].match?(/\s/) || after&.match?(WORD)
          return at unless blocked
        end
        at += 1
      end
      nil
    end

    def sign_at?(text, sign, at) = text[at] == sign[0] && (sign.length == 1 || text[at + 1] == sign[1])
    private_class_method :inline, :blocks, :spans, :opening, :closing, :sign_at?
  end
end

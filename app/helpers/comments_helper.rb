module CommentsHelper
  # Comment body for e-mail: escaped text, line breaks and formatting kept
  # (Collab::MessageFormat), @mentions in bold.
  def comment_body_html(comment)
    return comment.excerpt(100) if comment.body.blank?
    handles = Collab::Mentions.handles(comment.mentioned_users).values
    return Collab::MessageFormat.html(comment.body) if handles.empty?

    pattern = /(@(?:#{handles.sort_by { |h| -h.length }.map { |h| Regexp.escape(h) }.join("|")}))(?![[:alnum:]_])/i
    Collab::MessageFormat.html(comment.body) do |text|
      safe_join(text.split(pattern).each_with_index.map { |part, i| i.odd? ? content_tag(:strong, part) : h(part) })
    end
  end

  # Which message an answer of a thread is about, for an e-mail read far from
  # the discussion; nil for a message of its own.
  def thread_context(message)
    first = message.parent or return
    excerpt = first.deleted? ? t("collab.chat.thread.deleted") : first.excerpt(80)
    t("comment_mailer.in_thread", author: first.author_name, excerpt:)
  end
end

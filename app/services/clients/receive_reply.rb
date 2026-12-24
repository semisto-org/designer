require "mail"

module Clients
  # An e-mail answer of a guest (its raw source) becomes a message of their
  # project's client channel, with the pictures and files it carries. The
  # address it was sent to says who writes; Amazon's checks said it is
  # neither spam nor a virus. Automatic answers (out of office, bounces) are
  # left out, and one delivered twice counts once.
  #
  # When the conversation is closed, the guest is told their answer did not
  # arrive: silence would leave them waiting.
  class ReceiveReply
    MAX_FILES = 6
    # Logos and icons of signatures travel as small pictures.
    MIN_PICTURE_BYTES = 20.kilobytes

    def initialize(source, recipients:)
      @mail = Mail.new(source)
      @guest = ReplyAddress.guest(recipients)
    end

    # The messages created.
    def call
      return [] if @guest.nil? || automatic? || already_received?
      I18n.with_locale(@guest.locale) do
        return refuse unless @guest.active? && @guest.client_channel.chat_open?
        post
      end
    end

    private
      def post
        files = attachments
        first, *others = files
        messages = [ write(body, first, email_message_id: message_id) ]
        messages += others.map { |file| write("", file) }
        # They answered: they read what came before.
        @guest.update_columns(last_read_at: Time.current)
        messages.compact
      ensure
        files&.each { |file| file.tempfile.close! }
      end

      def write(text, file, **options)
        Post.new(@guest, body: text, file:, **options).call
      rescue Post::FileRefused
        # The words matter more than the file: they arrive, with its name.
        note = I18n.t("messages.client.file_missing", name: file.original_filename)
        Post.new(@guest, body: [ text.presence, note ].compact.join("\n\n"), **options).call
      rescue ActiveRecord::RecordInvalid => error
        # Nothing typed and nothing joined.
        Rails.logger.info("[client replies] nothing to keep from guest #{@guest.id}: #{error.message}")
        nil
      rescue ActiveRecord::RecordNotUnique
        nil
      end

      def refuse
        ClientMailer.not_delivered(@guest).deliver_later
        []
      end

      def automatic?
        auto = @mail.header["Auto-Submitted"]&.value.to_s.downcase
        (auto.present? && auto != "no") || @mail.header["X-Autoreply"].present? || @mail.header["X-Auto-Response-Suppress"].present? && @mail.subject.to_s.match?(/\A(Automatic reply|Réponse automatique|Automatisch antwoord)/i) ||
          @mail.header["Precedence"]&.value.to_s.downcase.in?(%w[bulk junk auto_reply]) || @mail.bounced? || @mail.header["Return-Path"]&.value.to_s.strip == "<>"
      end

      def message_id = @mail.message_id.presence&.truncate(250, omission: "") || "sha256:#{OpenSSL::Digest::SHA256.hexdigest(@mail.raw_source)}"

      def already_received?
        @guest.client_channel.messages.exists?(email_message_id: message_id)
      end

      def body
        ReplyText.extract(plain_text.to_s.scrub("")).truncate(ClientMessage::MAX_LENGTH)
      end

      def plain_text
        return @mail.text_part.decoded if @mail.text_part
        html = @mail.html_part || (@mail if @mail.mime_type == "text/html")
        return @mail.multipart? ? "" : @mail.decoded if html.nil?
        text = html.decoded.gsub(%r{<(style|script|head)\b.*?</\1>}mi, "").gsub(%r{<blockquote\b.*}mi, "").gsub(%r{<br\s*/?>|</(p|div|li|tr|h\d)>}i, "\n")
        CGI.unescapeHTML(ActionController::Base.helpers.strip_tags(text))
      end

      def attachments
        @mail.attachments.first(MAX_FILES * 3).filter_map do |part|
          data = part.decoded
          next if part.mime_type.to_s.start_with?("image/") && data.bytesize < MIN_PICTURE_BYTES
          # Invitations and signatures are not files anyone meant to send.
          next if part.mime_type.to_s.in?(%w[text/calendar application/pkcs7-signature application/pgp-signature])
          uploaded(part, data)
        end.first(MAX_FILES)
      end

      def uploaded(part, data)
        tempfile = Tempfile.new([ "reply", File.extname(part.filename.to_s) ], binmode: true)
        tempfile.write(data)
        tempfile.rewind
        ActionDispatch::Http::UploadedFile.new(tempfile:, filename: part.filename.presence || "file", type: part.mime_type)
      end
  end
end

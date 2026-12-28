module Imports
  module MySemisto
    # Brings the chat of a My Semisto project (its Campfire lines) into the
    # live discussion of a Terranova map (« Discussion de la carte »): one
    # Comment per line, with its author and its original date. See
    # lib/tasks/imports.rake for how to run it.
    #
    # - Dry run unless `confirm`: nothing is written, the report says what
    #   would happen.
    # - Quiet: messages are saved inside Comment.importing (no e-mail, digest,
    #   bell, push or live relay, no mention, no follow), and the members of
    #   the discussion get them as already read (mark_read), so years of
    #   history do not light up the bell.
    # - Re-runnable: each line is noted in the ImportRecord ledger (source
    #   "my_semisto", type "CampfireLine", the line's id); a line already
    #   there is never imported again, even if its comment was deleted since.
    # - Authors: a line carries a name and a My Semisto id, never an e-mail;
    #   the e-mail comes from the project's people (the `author_mapping`
    #   overrides or completes it, by My Semisto id or full name). A Terranova
    #   account with that e-mail (any case) is the author; otherwise an
    #   « ancien membre » account is created: real name and e-mail, no
    #   password, no invitation, no access to the map. Nova (the assistant)
    #   and other bots are left out.
    # - Thread replies become ordinary messages starting with a line that
    #   says what they answer.
    # - Files: the lines API gives the file posted with a line (`attachment`)
    #   and its voice note (`voice_note`), each with a signed download_url
    #   valid 30 minutes. The importer downloads it (Mcp::RemoteFile: HTTPS,
    #   public address, timeouts, size limit) and keeps it the way a file
    #   joined in the map's discussion is kept: a MapDocument out of the
    #   library (origin « chat »), outside the client's storage allowance,
    #   linked on the comment. An image is a document too, shown inline like
    #   any picture document: years of chat pictures would otherwise flood the
    #   map's photos. A message needs text, so a file-only line reads
    #   « 📎 name ». A file that cannot be copied (too large, no URL, download
    #   refused) leaves the note « 📎 Fichier : name (resté dans My Semisto) ».
    # - A line imported before files were copied, whose comment still holds
    #   that note and no file, gets its file on a re-run: the note becomes the
    #   file, in the same comment.
    class ChatImporter
      SOURCE = "my_semisto".freeze
      EXTERNAL_TYPE = "CampfireLine".freeze
      PARENT_EXCERPT = 80
      PREVIEW = 5
      BOT_NAMES = %w[nova].freeze

      Author = Data.define(:key, :name, :first_name, :email, :user) do
        def matched? = user&.persisted?
      end
      Message = Data.define(:line, :author, :text, :prefix, :file, :extra_files, :created_at) do
        def reply = prefix.present?
        def attachment = file.present?
      end
      # A line imported earlier whose comment still waits for its file.
      Repair = Data.define(:line, :comment, :file, :author)
      Fallback = Data.define(:name, :reason)

      class Report
        attr_accessor :map, :project_id, :recording_id, :base_url, :confirmed, :lines, :messages, :replies,
                      :attachments, :already, :bots, :without_email, :authors, :created, :users_created, :marked_read,
                      :repairs, :fallbacks, :files_copied, :bytes_copied, :repaired

        def initialize(**values)
          values.each { |key, value| public_send("#{key}=", value) }
          @messages ||= []
          @authors ||= {}
          @without_email ||= {}
          @created = 0
          @users_created = 0
          @marked_read = 0
          @repairs ||= []
          @fallbacks = []
          @files_copied = 0
          @bytes_copied = 0
          @repaired = 0
        end

        # The files the run will copy (new messages and repairs) and their weight.
        def files_to_copy
          (messages.filter_map(&:file) + repairs.map(&:file)).select { |file| ChatImporter.copyable(file).nil? }
        end

        def planned_fallbacks
          (messages.flat_map { |m| [ m.file, *m.extra_files ].compact } + repairs.map(&:file))
            .filter_map { |file| (reason = ChatImporter.copyable(file)) && Fallback.new(name: ChatImporter.file_name(file), reason:) }
        end

        def to_s
          t = ->(key, **values) { I18n.t("my_semisto_import.report.#{key}", **values) }
          matched = authors.values.select(&:matched?)
          created = authors.values.reject(&:matched?)
          out = []
          out << t.(:title, map: map.name, id: map.id)
          out << (confirmed ? t.(:confirmed) : t.(:dry_run))
          out << t.(:source, url: base_url, project: project_id, recording: recording_id)
          out << t.(:counts, lines:, messages: messages.size, replies: messages.count(&:reply), attachments: messages.count(&:attachment))
          out << t.(:already, count: already) if already.positive?
          out << t.(:repairs, count: repairs.size) if repairs.any?
          if confirmed
            out << t.(:files_done, count: files_copied, size: ActiveSupport::NumberHelper.number_to_human_size(bytes_copied, locale: :fr))
            fallbacks.each { |f| out << t.(:fallback, name: f.name, reason: t.("fallback_reasons.#{f.reason}")) }
          else
            copy = files_to_copy
            out << t.(:files_planned, count: copy.size, size: ActiveSupport::NumberHelper.number_to_human_size(copy.sum { _1["byte_size"].to_i }, locale: :fr))
            planned_fallbacks.each { |f| out << t.(:fallback, name: f.name, reason: t.("fallback_reasons.#{f.reason}")) }
          end
          out << t.(:bots, count: bots)
          out << t.(:matched_title, count: matched.size)
          matched.each { |a| out << t.(:matched, name: a.name, email: a.user.email_address, id: a.user.id) }
          out << t.(:unmatched_title, count: created.size)
          created.each { |a| out << t.(:unmatched, name: a.name, email: a.email) }
          if without_email.any?
            out << t.(:without_email_title)
            without_email.each { |name, count| out << t.(:without_email, name:, count:) }
          end
          if confirmed
            out << t.(:done, comments: self.created, users: users_created, reads: marked_read)
            out << t.(:repaired, count: repaired) if repaired.positive?
          elsif messages.any?
            out << t.(:preview_title, count: [ messages.size, PREVIEW ].min)
            messages.first(PREVIEW).each do |m|
              out << t.(:preview, at: I18n.l(m.created_at, format: "%d/%m/%Y %H:%M"), name: m.author.name)
              ChatImporter.body_for(m.text, m.prefix, m.file, copied: m.file && ChatImporter.copyable(m.file).nil?, extra: m.extra_files)
                .each_line { |line| out << "      #{line.chomp}" }
            end
            out << t.(:next_step)
          end
          out.join("\n")
        end
      end

      attr_reader :report

      # `author_mapping`: { "8" or "Antoine Vilain" => "antoine@example.org" }.
      def initialize(map:, client:, project_id:, recording_id: nil, confirm: false, author_mapping: {})
        @map = map
        @client = client
        @project_id = Integer(project_id)
        @recording_id = recording_id.presence && Integer(recording_id)
        @confirm = confirm
        @author_mapping = author_mapping.transform_keys { |key| key.to_s.strip.downcase }
      end

      def call
        recording_id = @recording_id || @client.campfire_id(@project_id)
        lines = @client.lines(recording_id)
        @people = @client.people(@project_id).index_by { |person| person["id"] }
        @report = Report.new(map: @map, project_id: @project_id, recording_id:, base_url: @client.base_url,
                             confirmed: @confirm, lines: lines.size, already: 0, bots: 0)
        plan(lines)
        write if @confirm
        report
      end

      # Turns an HTML body into plain text: paragraphs and breaks become new
      # lines, a link keeps its address in clear.
      def self.html_to_text(html)
        source = html.to_s
        return source.strip unless source.match?(/<[a-z!\/][^>]*>/i)
        fragment = Nokogiri::HTML::DocumentFragment.parse(source)
        fragment.css("a[href]").each do |link|
          href = link["href"].to_s.strip
          text = link.text.strip
          link.replace(text.blank? || text == href || href.start_with?("mailto:") ? (text.presence || href) : "#{text} (#{href})")
        end
        fragment.css("br").each { |node| node.replace("\n") }
        fragment.css("p, div, li, h1, h2, h3, h4, blockquote, pre, tr").each { |node| node.add_next_sibling("\n") }
        fragment.css("li").each { |node| node.prepend_child("- ") }
        fragment.text.gsub(/ /, " ").gsub(/[ \t]+\n/, "\n").gsub(/\n{3,}/, "\n\n").strip
      end

      # nil when the file can be copied, else why not (a key of
      # my_semisto_import.report.fallback_reasons).
      def self.copyable(file)
        return :no_url if file["download_url"].blank?
        return :too_large if file["byte_size"].to_i > MapDocument::MAX_BYTES
        nil
      end

      def self.file_name(file) = file["filename"].presence || file["name"].presence

      def self.placeholder(file)
        name = file && file_name(file)
        name ? I18n.t("my_semisto_import.attachment", name:) : I18n.t("my_semisto_import.attachment_unnamed")
      end

      # The comment's text: the reply line, the line's own text, then the
      # file: « 📎 name » when it is copied and the line had no text (a
      # message needs text), the « stayed in My Semisto » note when it is not.
      def self.body_for(text, prefix, file, copied:, extra: [])
        parts = [ prefix.presence, text.presence ]
        if file
          parts << (copied ? (text.blank? ? "📎 #{file_name(file) || '…'}" : nil) : placeholder(file))
        elsif text.blank?
          parts << placeholder(nil)
        end
        parts.concat(extra.map { placeholder(_1) })
        parts.compact.join("\n").truncate(Comment::MAX_LENGTH, omission: "…")
      end

      private
        def plan(lines)
          ledger = ImportRecord.where(map: @map, source: SOURCE, external_type: EXTERNAL_TYPE).index_by(&:external_id)
          by_id = lines.index_by { |line| line["id"] }
          lines.each do |line|
            next report.bots += 1 if bot?(line)
            if (entry = ledger[line["id"].to_s])
              report.already += 1
              plan_repair(line, entry)
              next
            end
            author = author_for(line)
            next report.without_email[line["author"].to_s] = report.without_email[line["author"].to_s].to_i + 1 unless author

            files = files_of(line)
            parent = by_id[line["thread_parent_id"]] if line["thread_parent_id"]
            report.messages << Message.new(line:, author:, text: self.class.html_to_text(line["body"]),
                                           prefix: (reply_prefix(parent) if parent), file: files.first, extra_files: files.drop(1),
                                           created_at: Time.zone.parse(line["created_at"].to_s) || Time.current)
          end
        end

        # The attachment first, then the voice note.
        def files_of(line)
          [ line["attachment"], line["voice_note"] ].select { |file| file.is_a?(Hash) }
        end

        # A comment imported before files were copied: still the note, no file.
        def plan_repair(line, entry)
          file = files_of(line).first
          return unless file && entry.record_type == "Comment"
          comment = Comment.find_by(id: entry.record_id)
          return unless comment && comment.map_document_id.nil? && comment.map_photo_id.nil?
          return unless [ self.class.placeholder(file), self.class.placeholder(nil) ].any? { comment.body.include?(_1) }
          report.repairs << Repair.new(line:, comment:, file:, author: comment.author)
        end

        def write
          ActiveRecord::Base.transaction do
            Comment.importing do
              report.messages.each { |message| import(message) }
              report.repairs.each { |repair| repair!(repair) }
            end
            mark_read
          end
        end

        def import(message)
          author = message.author
          unless author.user.persisted?
            author.user.save!
            report.users_created += 1
          end
          document = copy(message.file, author.user, message.created_at) if message.file
          body = self.class.body_for(message.text, message.prefix, message.file, copied: document.present?, extra: message.extra_files)
          comment = Comment.create!(commentable: @map, author: author.user, body:, map_document: document,
                                    created_at: message.created_at, updated_at: message.created_at)
          ImportRecord.create!(map: @map, source: SOURCE, external_type: EXTERNAL_TYPE, external_id: message.line["id"].to_s,
                               record: comment, imported_at: Time.current)
          report.created += 1
        end

        # The note becomes the file, in the same comment, without touching its
        # dates or marking it edited.
        def repair!(repair)
          document = copy(repair.file, repair.author, repair.comment.created_at)
          return unless document
          copied = "📎 #{self.class.file_name(repair.file) || '…'}"
          body = repair.comment.body.sub(self.class.placeholder(repair.file), copied).sub(self.class.placeholder(nil), copied)
          repair.comment.update_columns(body:, map_document_id: document.id)
          report.repaired += 1
        end

        # Downloads one file of a line into a chat document of the map; nil
        # (and a fallback in the report) when it cannot be copied.
        def copy(file, uploader, at)
          if (reason = self.class.copyable(file))
            report.fallbacks << Fallback.new(name: self.class.file_name(file), reason:)
            return nil
          end
          fetched = Mcp::RemoteFile.fetch(file["download_url"], max_bytes: MapDocument::MAX_BYTES)
          blob = ActiveStorage::Blob.create_and_upload!(io: fetched.io, filename: self.class.file_name(file) || fetched.filename,
                                                        content_type: file["content_type"].presence || fetched.content_type)
          document = ActiveRecord::Base.transaction(requires_new: true) do
            @map.all_documents.create!(uploaded_by: uploader, origin: "chat", in_library: false, skip_storage_quota: true,
                                       file: blob, created_at: at, updated_at: at)
          end
          report.files_copied += 1
          report.bytes_copied += blob.byte_size
          document
        rescue Mcp::RemoteFile::Error => error
          report.fallbacks << Fallback.new(name: self.class.file_name(file), reason: error.code == "too_large" ? :too_large : :download)
          nil
        rescue ActiveRecord::RecordInvalid
          blob&.purge_later
          report.fallbacks << Fallback.new(name: self.class.file_name(file), reason: :refused)
          nil
        ensure
          fetched&.io&.close!
        end

        # The members of the discussion have « read » up to the newest imported
        # message, but never past a real message they have not read yet.
        def mark_read
          return if report.messages.empty?
          newest = report.messages.map(&:created_at).max
          imported = ImportRecord.where(map: @map, source: SOURCE, external_type: EXTERNAL_TYPE, record_type: "Comment").select(:record_id)
          @map.chat_participants.find_each do |user|
            last_read = CommentRead.find_by(user:, commentable: @map)&.last_read_at
            next if last_read && last_read >= newest
            pending = @map.comments.visible.where(commentable_type: "Map").where.not(author_id: user.id).where.not(id: imported)
            pending = pending.where("created_at > ?", last_read) if last_read
            first_unread = pending.minimum(:created_at)
            at = first_unread && first_unread <= newest ? first_unread - 0.001 : newest
            next if last_read && last_read >= at
            CommentRead.mark!(user, @map, at:)
            report.marked_read += 1
          end
        end

        def bot?(line)
          return true if line["chatbot_id"].present?
          person = @people[line["author_id"]]
          BOT_NAMES.include?(line["author"].to_s.strip.downcase) || person&.dig("email").to_s.start_with?("nova@")
        end

        def author_for(line)
          key = line["author_id"].presence || line["author"].to_s
          return report.authors[key] if report.authors.key?(key)
          person = @people[line["author_id"]] || {}
          name = line["author"].presence || person["name"].to_s
          email = (@author_mapping[line["author_id"].to_s] || @author_mapping[name.strip.downcase] || person["email"]).to_s.strip.downcase.presence
          return nil unless email
          user = User.find_by("LOWER(email_address) = ?", email) || User.new(email_address: email, name:)
          report.authors[key] = Author.new(key:, name:, first_name: person["first_name"].presence || name.split.first, email:, user:)
        end

        def reply_prefix(parent)
          person = @people[parent["author_id"]] || {}
          first_name = person["first_name"].presence || parent["author"].to_s.split.first.presence || "?"
          excerpt = self.class.html_to_text(parent["body"]).squish
          excerpt = "#{excerpt[0, PARENT_EXCERPT].rstrip}…" if excerpt.length > PARENT_EXCERPT
          excerpt = self.class.placeholder(files_of(parent).first) if excerpt.blank?
          I18n.t("my_semisto_import.reply_prefix", name: first_name, excerpt:)
        end
    end
  end
end

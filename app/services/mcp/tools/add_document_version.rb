module Mcp
  module Tools
    # A new version of a document of the library: a file sent with
    # create_upload, or the new text of a Markdown document. By default it
    # is proposed (« proposed »): the editors see it beside the document,
    # open it, and accept or decline it; nothing changes until then. With
    # mode « replace » (only when the person asked for it), it becomes the
    # current file at once. Either way the document keeps its id, title,
    # tags and addresses, and the former file stays in its history.
    class AddDocumentVersion < Base
      include DocumentHelpers
      include UploadHelpers

      MODES = %w[propose replace].freeze

      requirement :write
      arguments(
        properties: {
          map_id: { type: "integer", minimum: 1, description: :map_id },
          document_id: { type: "integer", minimum: 1, description: :document_id },
          signed_id: { type: "string", minLength: 10, maxLength: 1000, description: :signed_id },
          content: { type: "string", minLength: 1, maxLength: AddDocument::MAX_CHARS, description: :version_content },
          note: { type: "string", minLength: 1, maxLength: 2000, description: :version_note },
          mode: { type: "string", enum: MODES, default: "propose", description: :version_mode },
          addresses_note_ids: { type: "array", items: { type: "integer", minimum: 1 }, maxItems: 200, uniqueItems: true, description: :version_addresses_note_ids }
        },
        required: %w[map_id document_id note]
      )
      hints(read_only: false, destructive: false, idempotent: false)

      def perform(map_id:, document_id:, note:, signed_id: nil, content: nil, mode: "propose", addresses_note_ids: [])
        map = find_map!(map_id)
        require_write!(map)
        document = find_document!(map, document_id)
        raise ToolError, t("errors.version_file_missing") if signed_id.blank? == content.blank?
        raise ToolError, t("errors.document_not_markdown") if content && !document.markdown?
        unknown = addresses_note_ids - document.annotations.ids
        raise ToolError, t("errors.unknown_document_notes", ids: unknown.join(", ")) if unknown.any?
        version = nil
        resolved = []
        ActiveRecord::Base.transaction do
          upload = claim_upload!(map, signed_id) if signed_id
          attachable = upload ? upload.blob : { io: StringIO.new(content), filename: document.file.filename.to_s, content_type: "text/markdown", identify: false }
          if mode == "replace"
            document.replace_file!(attachable, by: user, note:, source: "ai")
            resolved = document.resolve_notes!(addresses_note_ids, by: user)
          else
            version = document.propose_version!(attachable, by: user, note:, source: "ai", addresses: addresses_note_ids)
          end
          upload&.update!(attached_at: Time.current)
        end
        map.touch
        document_json(document.reload).merge(
          proposed_version_id: version&.id, url: documents_url(map),
          addresses_note_ids: version&.addresses_note_ids.presence,
          resolved_note_ids: resolved.map(&:id).presence,
          next_step: t(mode == "replace" ? "notes.version_replaced" : "notes.version_proposed")
        ).compact
      rescue FileAttacher::Refused => e
        raise ToolError, "#{e.code} : #{e.message}"
      rescue ActiveRecord::RecordInvalid => e
        raise ToolError, t("errors.document_invalid", details: e.record.errors.full_messages.to_sentence)
      end

      private
        def summarize_arguments(arguments)
          arguments.except(:content).merge(content_chars: arguments[:content]&.size).compact
            .transform_values { |v| v.is_a?(String) ? v.first(200) : v }
        end

        def summarize_result(data) = { document_id: data[:id], proposed_version_id: data[:proposed_version_id], notes: data[:addresses_note_ids]&.size }.compact
    end
  end
end

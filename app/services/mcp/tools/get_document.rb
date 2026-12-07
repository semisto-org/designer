module Mcp
  module Tools
    # One document of the library and what it says: the text of a PDF, of a
    # word-processor or plain-text file (in pages of MAX_CHARS characters),
    # or the image itself. Other files say why they cannot be read here.
    class GetDocument < Base
      include DocumentHelpers

      MAX_CHARS = 40_000

      arguments(
        properties: {
          map_id: { type: "integer", minimum: 1, description: :map_id },
          document_id: { type: "integer", minimum: 1, description: :document_id },
          offset: { type: "integer", minimum: 0, default: 0, description: :offset },
          version_id: { type: "integer", minimum: 1, description: :version_id }
        },
        required: %w[map_id document_id]
      )
      hints

      def perform(map_id:, document_id:, offset: 0, version_id: nil)
        map = find_map!(map_id)
        document = find_document!(map, document_id, discussion: true)
        versions = visible_versions(map, document)
        version = version_id && (versions.find_by(id: version_id) or raise ToolError, t("errors.version_not_found", id: version_id))
        read = DocumentReader.new(version || document).call
        data = document_json(document).merge(
          versions: versions.newest_first.includes(:uploaded_by, :decided_by, file_attachment: :blob).map { version_json(_1) }.presence,
          reading_version: version && version_json(version),
          url: documents_url(map), format: read.format
        ).compact
        case read.format
        when "image"
          @image = read.image
          data
        when "text"
          text = read.text
          slice = text[offset, MAX_CHARS].to_s
          after = offset + slice.size
          data.merge(
            pages: read.pages, total_chars: text.size, offset:, text: slice,
            next_offset: after < text.size ? after : nil
          ).compact
        else
          data.merge(reason: t("document_unreadable.#{read.reason}"))
        end
      end

      private
        # A proposal is the editors' until accepted; readers see the history.
        def visible_versions(map, document)
          %w[owner editor].include?(map.role_for(user)) ? document.versions : document.versions.past
        end

        def content_for(data)
          return super unless @image
          super + [ { type: "image", data: Base64.strict_encode64(@image), mimeType: "image/jpeg" } ]
        end

        def summarize_result(data) = { document_id: data[:id], format: data[:format] }
    end
  end
end

module Mcp
  module Tools
    # The notes the team pinned on the pages of a document (« Commenter un
    # PDF »): where each one sits (page, the text it covers), what it says and
    # the discussion that followed, open or resolved. The AI reads them to sum
    # up a review, to see what is still debated, and to write a new version
    # that answers them. It does not write in them: it proposes to the person
    # what to answer, or a new version of the document.
    class ListDocumentNotes < Base
      include DocumentHelpers

      arguments(
        properties: {
          map_id: { type: "integer", minimum: 1, description: :map_id },
          document_id: { type: "integer", minimum: 1, description: :document_id },
          include_resolved: { type: "boolean", default: false, description: :notes_include_resolved }
        },
        required: %w[map_id document_id]
      )
      hints

      def perform(map_id:, document_id:, include_resolved: false)
        map = find_map!(map_id)
        document = find_document!(map, document_id)
        all = document.annotations
        scope = include_resolved ? all : all.open
        notes = scope.in_reading_order.includes(:author, :resolved_by, comments: %i[author agent]).to_a
        # Proposed versions waiting for a decision, by the notes they answer.
        @proposals = document.versions.proposed.pluck(:id, :addresses_note_ids)
        {
          document: document_json(document),
          open: all.open.count,
          resolved: all.resolved.count,
          notes: notes.map { |note| note_json(note) },
          url: "#{origin}/maps/#{map.id}/documents?open=#{document.id}",
          next_step: (t("notes.document_notes_next") if all.open.exists?)
        }.compact
      end

      private
        def note_json(note)
          comments = note.comments.select { |c| c.deleted_at.nil? }.sort_by { |c| [ c.created_at, c.id ] }
          {
            id: note.id, page: note.page, quote: note.quote,
            # The box on the page, as fractions of its width and height from the top left.
            rect: note.rect,
            resolved: note.resolved? || nil,
            resolved_by: note.resolved_by&.display_name,
            # The version of the document that answered it, when one did.
            resolved_in_version: note.resolved_in_version,
            # Proposed versions (add_document_version) that say they answer it.
            answered_by_proposals: @proposals.filter_map { |id, ids| id if ids.include?(note.id) }.presence,
            # Written on an earlier version of the file: the passage may have moved.
            earlier_version: !note.on_current_file? || nil,
            messages: comments.map do |c|
              { author: c.author_name, by_ai_colleague: c.by_agent? || nil, body: c.body, created_at: c.created_at.iso8601 }.compact
            end,
            link: "#{origin}#{note.comment_path}"
          }.compact
        end

        def summarize_result(data) = { document_id: data[:document][:id], notes: data[:notes].size }
    end
  end
end

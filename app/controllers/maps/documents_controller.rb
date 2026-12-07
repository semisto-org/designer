# The map's « Documents » library: a full page and its JSON. Everyone on the
# map reads and downloads; editors add, rename, tag and remove. Documents
# sent with the project sheet (by the team or through its private link)
# live here too, and so, once added, do the files joined to a message of the
# discussion (`in_library: false` until then, read by its members only).
# A Markdown document opens as a page of its own (show),
# read by everyone, written in place by editors (content). A word-processor
# file is turned into a PDF beside it on an editor's request (convert_to_pdf).
module Maps
  class DocumentsController < ApplicationController
    include MapScoped
    include ServesMapDocuments

    before_action :set_map
    before_action :require_editor!, except: %i[index show file content]
    before_action :set_document, only: %i[show update destroy file content update_content collab convert_to_pdf]
    before_action :require_markdown!, only: %i[show content update_content collab]

    def index
      respond_to do |format|
        format.html do
          render inertia: "maps/documents/index", props: {
            map: @map.as_inertia(Current.user).slice(:id, :name, :areaM2, :role, :teamId)
              .merge(offerBuilder: Offer.shown_to?(@map, Current.user), timeEntries: TimeEntry.tab_for?(@map, Current.user),
                   deliverable: Entitlements.for_map(@map).deliverables?),
            documents: documents_json,
            canEdit: editor?,
            limits: document_limits
          }
        end
        format.json { render json: { documents: documents_json, limits: document_limits } }
      end
    end

    # A Markdown page: read like a page of the notebook, edited in place,
    # printed (or saved as PDF) under the team's or the pro's logo.
    def show
      render inertia: "maps/documents/show", props: {
        map: { id: @map.id, name: @map.name },
        document: as_json(@document),
        content: @document.markdown_content,
        checksum: @document.content_checksum,
        canEdit: editor?,
        letterhead: @map.letterhead,
        theme: DocumentTheme.for_map(@map).as_json
      }
    end

    def create
      return create_markdown if params.dig(:document, :markdown).present?
      document = @map.all_documents.new(document_params.merge(uploaded_by: Current.user, origin: origin_param))
      document.in_library = false if origin_param == "chat"
      document.save ? render(json: as_json(document), status: :created) : render_document_errors(document)
    end

    def content
      render json: { content: @document.markdown_content, checksum: @document.content_checksum, document: as_json(@document) }
    end

    # What the shared editor starts from: the text and the edits made
    # together so far (MapDocumentChannel), joined in the browser.
    def collab
      render json: { content: @document.markdown_content, checksum: @document.content_checksum, **@document.collab_state }
    end

    # Saves the editor's text. `base` is the checksum it read: when the text
    # changed meanwhile, nothing is written and the current text comes back.
    # A save from the shared editor (`live`) has no base: everyone on the
    # page holds the same text. `mine: false` says the last edit came from
    # someone else on the page, who stays its author; `epoch` is the shared
    # text it was written in: once the file was rewritten from elsewhere,
    # a late save of the former text is refused.
    def update_content
      text = params.require(:content).to_s
      if text.bytesize > MapDocument::MAX_MARKDOWN_BYTES
        return render json: { message: t("documents.markdown.errors.too_long") }, status: :unprocessable_entity
      end
      if ActiveModel::Type::Boolean.new.cast(params[:live])
        mine = params[:mine].nil? || ActiveModel::Type::Boolean.new.cast(params[:mine])
        epoch = params[:epoch].presence&.to_i
        @document.replace_markdown!(text, by: mine ? Current.user : (@document.content_edited_by || Current.user), live: true, epoch:)
      else
        @document.replace_markdown!(text, by: Current.user, base: params[:base].presence)
      end
      render json: { document: as_json(@document.reload), checksum: @document.content_checksum }
    rescue MapDocument::StaleContent
      @document.reload
      render json: {
        message: t("documents.markdown.errors.stale", name: @document.content_edited_by&.display_name || t("documents.markdown.someone")),
        content: @document.markdown_content, checksum: @document.content_checksum, document: as_json(@document)
      }, status: :conflict
    end

    # `in_library: true` adds a document joined to a message to the library;
    # it never takes one out (delete it from the library instead).
    def update
      @document.in_library = true if ActiveModel::Type::Boolean.new.cast(params.dig(:document, :in_library))
      @document.assign_attributes(document_params(%i[title description in_deliverable public_link]))
      @document.save ? render(json: as_json(@document)) : render_document_errors(@document)
    end

    # { from: "analyse", to: "Analyses de sol" }: every document of the map
    # tagged « analyse » now carries « Analyses de sol » (the shelves merge
    # when that name is already used). Answers the whole library again.
    def rename_tag
      from, to = params.values_at(:from, :to).map { MapDocument.normalize_tag(_1) }
      return render json: { message: t("documents.errors.tag_blank") }, status: :unprocessable_entity if from.blank? || to.blank?
      renamed = @map.all_documents.rename_tag!(from, to)
      render json: { renamed:, documents: documents_json }
    rescue ActiveRecord::RecordInvalid => e
      render json: { message: e.record.errors.full_messages.to_sentence }, status: :unprocessable_entity
    end

    def destroy
      @document.destroy!
      head :no_content
    end

    # Starts the PDF of a .docx (.doc, .odt, .rtf): the library asks again
    # until the new document is there (or the source says it failed).
    def convert_to_pdf
      unless @document.convertible_to_pdf?
        return render json: { message: t("documents.pdf_conversion.not_convertible") }, status: :unprocessable_entity
      end
      @document.request_pdf!(by: Current.user)
      render json: as_json(@document.reload), status: :accepted
    end

    # /maps/:map_id/documents/:id/file?size=thumb|large|original|download
    def file
      serve_document(@document)
    end

    private
      def editor? = %w[owner editor].include?(@role)

      # A document joined to a message, not yet in the library, is the
      # discussion's: its members only.
      def set_document
        @document = @map.all_documents.find(params[:id])
        raise ActiveRecord::RecordNotFound if !@document.in_library? && !@map.chat_member?(Current.user)
      end

      def require_markdown!
        return if @document.editable_markdown?
        respond_to do |format|
          format.html { redirect_to map_documents_path(@map, open: @document.id) }
          format.json { render json: { message: t("documents.markdown.errors.not_markdown") }, status: :unprocessable_entity }
        end
      end

      def create_markdown
        raw = params.require(:document).permit(:title, :content, tags: [])
        title = raw[:title].to_s.squish.presence || t("documents.markdown.untitled")
        document = MapDocument.build_markdown(map: @map, title:, content: raw[:content].to_s, by: Current.user, tags: Array(raw[:tags]))
        document.save ? render(json: as_json(document), status: :created) : render_document_errors(document)
      end

      def origin_param
        params.dig(:document, :origin).presence_in(MapDocument::ORIGINS) || "library"
      end

      def documents_json
        @map.documents.newest_first.includes(:uploaded_by, :content_edited_by, :file_replaced_by, :versions, { form_response: :form }, file_attachment: :blob, thumbnail_attachment: :blob).map { as_json(_1) }
      end

      def as_json(document)
        document.as_inertia(url: ->(doc, size) { file_map_document_path(@map, doc, size:) }, excerpt: true)
      end
  end
end

# A large document for the « Documents » library, sent in parts instead of
# one request: Cloudflare, in front of the app, refuses any request over
# 100 MB while a document may weigh up to MapDocument::MAX_BYTES, and a
# long request from a modest connection is cut by the proxies anyway. Each
# part goes through PUT /mcp/uploads/:token/parts/:n, as a large video's do
# (Maps::PhotoUploadsController).
#
#   POST /maps/:map_id/document_uploads             { file: { filename, byte_size, content_type } }
#     → { upload: { id, partsUrl, partSize, partCount } }
#   POST /maps/:map_id/document_uploads/:id/complete  { checksum, document: { title, description, tags, origin, thumbnail } }
#     → 202, the parts are put together in the background (DocumentUploadJob)
#   GET  /maps/:map_id/document_uploads/:id
#     → { status: "processing" | "done" | "failed", document?, message? }
module Maps
  class DocumentUploadsController < ApplicationController
    include MapScoped

    CHECKSUM = %r{\A[A-Za-z0-9+/]{22}==\z}

    before_action :set_map
    before_action :require_editor!
    before_action :set_upload, only: %i[show complete]

    def create
      file = params.require(:file).permit(:filename, :byte_size, :content_type)
      filename = file[:filename].to_s
      byte_size = file[:byte_size].to_i
      refusal = refusal_for(filename, byte_size)
      return render json: { message: refusal }, status: :unprocessable_content if refusal

      upload = McpUpload.transaction do
        blob = ActiveStorage::Blob.create_before_direct_upload!(
          filename:, byte_size:, checksum: nil, content_type: file[:content_type].presence || "application/octet-stream", metadata: { composed: true }
        )
        McpUpload.create!(blob:, map: @map, user: Current.user, kind: McpUpload::WEB_DOCUMENT, part_size: McpUpload.web_photo_part_size)
      end
      render json: {
        upload: { id: upload.id, partsUrl: mcp_upload_part_path(upload.part_token, 0).delete_suffix("/0"), partSize: upload.part_size, partCount: upload.part_count }
      }, status: :created
    end

    # Every part arrived: records the MD5 the browser read and what was typed
    # (a PDF's first page drawn by the browser too), then hands the parts to
    # DocumentUploadJob.
    def complete
      return render json: state unless @upload.attached_at.nil? && @upload.failure.nil? && @upload.blob.checksum.nil?
      checksum = params[:checksum].to_s
      return render json: { message: t("documents.errors.checksum_mismatch") }, status: :unprocessable_content unless checksum.match?(CHECKSUM)
      missing = @upload.missing_parts
      return render json: { message: t("documents.errors.parts_missing"), missing: }, status: :unprocessable_content if missing.any?

      typed = params.fetch(:document, {}).permit(:title, :description, :origin, tags: []).to_h
      thumbnail = params.dig(:document, :thumbnail)
      if thumbnail.respond_to?(:read)
        typed["thumbnail"] = ActiveStorage::Blob.create_and_upload!(io: thumbnail, filename: thumbnail.original_filename.presence || "apercu.jpg",
                                                                    content_type: thumbnail.content_type).signed_id
      end
      @upload.blob.update!(checksum:)
      @upload.update!(photo_params: typed)
      DocumentUploadJob.perform_later(@upload)
      render json: state, status: :accepted
    end

    def show
      render json: state
    end

    private
      # Only whoever sent it follows an upload.
      def set_upload
        @upload = McpUpload.find_by(id: params[:id], map: @map, user: Current.user, kind: McpUpload::WEB_DOCUMENT)
        render json: { message: t("documents.errors.upload_expired") }, status: :not_found unless @upload
      end

      def state
        if @upload.map_document
          { status: "done", document: @upload.map_document.as_inertia(url: ->(doc, size) { file_map_document_path(@map, doc, size:) }, excerpt: true) }
        elsif @upload.failure
          { status: "failed", message: @upload.failure }
        else
          { status: "processing" }
        end
      end

      # The same rules as MapDocument, said before a byte travels.
      def refusal_for(filename, byte_size)
        return t("documents.errors.file_missing") unless byte_size.positive? && filename.present?
        return t("documents.errors.too_large", name: filename, max: MapDocument::MAX_BYTES / 1.megabyte) if byte_size > MapDocument::MAX_BYTES
        return unless Billing.enabled?
        usage = StorageUsage.for_map(@map)
        StorageUsage.full_message(usage) unless usage.allows?(byte_size)
      end
  end
end

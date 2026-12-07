# Puts together the parts of a large document sent from the « Documents »
# library, checks it against the MD5 the browser read, and makes the
# document with what the person typed. The browser asks
# Maps::DocumentUploadsController#show until the upload says which document
# it became, or why it could not.
class DocumentUploadJob < ApplicationJob
  queue_as :default

  def perform(upload)
    return if upload.attached? || upload.failure.present?
    upload.assemble!
    return new_version(upload) if upload.photo_params&.dig("document_id")
    document = build_document(upload)
    if document.save
      upload.update!(attached_at: Time.current, map_document: document)
    else
      fail_with(upload, document.errors.full_messages.to_sentence)
    end
  rescue McpUpload::Incomplete => e
    fail_with(upload, I18n.t(e.missing.any? ? "documents.errors.parts_missing" : "documents.errors.checksum_mismatch"))
  end

  private
    # A new file for a document already in the library: it replaces the
    # current one, or waits for an editor as a proposal.
    def new_version(upload)
      typed = upload.photo_params
      document = upload.map.all_documents.find_by(id: typed["document_id"])
      return fail_with(upload, I18n.t("documents.errors.document_gone")) unless document
      thumbnail = typed["thumbnail"].presence && ActiveStorage::Blob.find_signed(typed["thumbnail"])
      if ActiveModel::Type::Boolean.new.cast(typed["proposed"])
        document.propose_version!(upload.blob, by: upload.user, note: typed["note"], thumbnail:)
      else
        document.replace_file!(upload.blob, by: upload.user, note: typed["note"], thumbnail:)
      end
      upload.update!(attached_at: Time.current, map_document: document)
    rescue ActiveRecord::RecordInvalid => e
      fail_with(upload, e.record.errors.full_messages.to_sentence)
    end

    def build_document(upload)
      typed = (upload.photo_params || {}).stringify_keys
      origin = typed["origin"].presence_in(MapDocument::ORIGINS) || "library"
      document = upload.map.all_documents.new(
        title: typed["title"], description: typed["description"], tags: Array(typed["tags"]),
        uploaded_by: upload.user, origin:, file: upload.blob
      )
      document.in_library = false if origin == "chat"
      thumbnail = typed["thumbnail"].presence && ActiveStorage::Blob.find_signed(typed["thumbnail"])
      document.thumbnail = thumbnail if thumbnail
      document
    end

    # The row stays (the browser reads `failure`); the parts and the file go,
    # and McpUploadPurgeJob takes the rest a day later.
    def fail_with(upload, message)
      thumbnail = upload.photo_params&.dig("thumbnail").presence
      ActiveStorage::Blob.find_signed(thumbnail)&.purge if thumbnail
      upload.delete_parts
      upload.blob.service.delete(upload.blob.key)
      upload.update!(failure: message.presence || I18n.t("documents.errors.upload_failed"))
    end
end

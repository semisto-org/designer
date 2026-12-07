# One version of a map document that is not the one shown (MapDocument keeps
# the current file, so its private and public addresses never change):
#
# - « past »: a file the document carried before it was replaced. It keeps
#   its number, author, date and note; it can be downloaded or restored.
# - « proposed »: a new file someone (a person, or an AI through the MCP)
#   puts forward. Nobody outside the editors sees it until an editor accepts
#   it (it becomes the current file, the former one goes into the history).
# - « declined »: a proposal an editor turned down, kept with its note.
#
# The file is an Active Storage attachment that may share its blob with the
# document (the file a replaced document carried, the proposal accepted):
# Active Storage never purges a blob still attached somewhere else.
class MapDocumentVersion < ApplicationRecord
  include CountsTowardStorage

  STATUSES = %w[past proposed declined].freeze
  SOURCES = %w[human ai].freeze

  belongs_to :document, class_name: "MapDocument", foreign_key: :map_document_id, inverse_of: :versions
  belongs_to :map
  belongs_to :uploaded_by, class_name: "User", optional: true
  belongs_to :decided_by, class_name: "User", optional: true

  has_one_attached :file
  has_one_attached :thumbnail

  validates :status, inclusion: { in: STATUSES }
  validates :source, inclusion: { in: SOURCES }
  validates :note, length: { maximum: 2000 }
  validate :file_is_acceptable

  scope :past, -> { where(status: "past") }
  scope :proposed, -> { where(status: "proposed") }
  scope :declined, -> { where(status: "declined") }
  # Newest first: the latest past version, the latest proposal.
  scope :newest_first, -> { order(created_at: :desc, id: :desc) }

  # The notes left on the document that this version says it answers.
  def addressed_notes = document.annotations.where(id: addresses_note_ids)

  def past? = status == "past"
  def proposed? = status == "proposed"
  def declined? = status == "declined"

  # What DocumentReader and the file route need, like a document.
  def extension = file.attached? ? File.extname(file.filename.to_s).delete(".").downcase : nil
  def kind = MapDocument::KINDS.find { |_, extensions| extensions.include?(extension) }&.first || "other"

  def preview
    return nil unless file.attached?
    return "image" if MapDocument::PREVIEW_IMAGE_TYPES.include?(file.blob.content_type)
    "pdf" if file.blob.content_type == "application/pdf"
  end

  def served(size)
    case size
    when "thumb"
      return [ file.variant(resize_to_limit: [ 480, 480 ], format: :jpeg, saver: { strip: true, quality: 80 }).processed, :inline ] if preview == "image"
      [ thumbnail.attached? ? thumbnail : nil, :inline ]
    when "download"
      [ file, :attachment ]
    else
      [ file, preview ? :inline : :attachment ]
    end
  end

  # JSON for the document viewer. `url` builds the file's address.
  def as_inertia(url:)
    blob = file.attached? ? file.blob : nil
    {
      id:, number:, status:, source:, note:,
      addressesNoteIds: addresses_note_ids,
      uploadedBy: uploaded_by&.display_name, uploadedAt: uploaded_at.iso8601,
      decidedBy: decided_by&.display_name, decidedAt: decided_at&.iso8601,
      filename: blob&.filename&.to_s, contentType: blob&.content_type, byteSize: blob&.byte_size,
      preview:, kind:,
      thumbUrl: (preview == "image" || thumbnail.attached?) ? url.call(self, "thumb") : nil,
      fileUrl: url.call(self, "original"),
      downloadUrl: url.call(self, "download")
    }
  end

  private
    def file_is_acceptable
      return errors.add(:base, I18n.t("documents.errors.file_missing")) unless file.attached?
      # A former file was accepted under the rules of its day.
      if !past? && file.blob.byte_size > MapDocument::MAX_BYTES
        errors.add(:base, I18n.t("documents.errors.too_large", name: file.blob.filename.to_s, max: MapDocument::MAX_BYTES / 1.megabyte))
      end
    end
end

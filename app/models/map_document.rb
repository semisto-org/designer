# A document of a map's library: an architect's plan, a surveyor's report,
# a soil analysis, a permit, an old photo… Everyone on the map reads them;
# editors add, tag and remove them. The people behind the project add theirs
# from the project sheet's private link (`project_sheet_link`).
#
# The file is an Active Storage attachment. Images get variants for the
# library's tiles and preview; a PDF gets the first page as a small JPEG
# (`thumbnail`), drawn by the browser at upload (pdf.js), then by the
# server (MapDocumentThumbnailJob), which also covers PDFs sent through the
# MCP server. A PDF heavier than `compress_pdf_above` is compressed
# in the background (CompressMapDocumentJob) and the lighter copy replaces
# the original, to spare storage. A PDF heavier than `compress_pdf_up_to`
# is kept as sent: Ghostscript would need more memory than the server has
# (a 284 MB plan got the container killed). A compression still « pending »
# after COMPRESSION_STALE_AFTER was lost (the job was killed): it reads as
# « unchanged », and `release_stale_compressions!` writes it so.
#
# A file joined to a message of the map's discussion is a document too, out of
# the library (`in_library: false`, origin « chat ») until someone adds it
# there in one click; only the discussion's members open it until then.
#
# A Markdown file (.md) is read as a page and edited in place
# (`replace_markdown!`): the file stays plain Markdown, so it downloads, and
# the MCP reads and writes it, like any other.
#
# A word-processor file (.docx, .doc, .odt, .rtf) is turned into a PDF on
# request (`request_pdf!`, ConvertMapDocumentToPdfJob): the PDF is a new
# document beside it, which the browser shows and the AI reads page by page.
#
# A document can be replaced by a new version of its file (`replace_file!`)
# while it keeps its id, title, tags and links (private and public): the
# former file goes into its history (MapDocumentVersion, « past »), where it
# can be downloaded or restored. A new version can also be proposed first
# (`propose_version!`), seen by the editors, then accepted or declined.
class MapDocument < ApplicationRecord
  include PubliclyShareable
  PUBLIC_LINK_SEGMENT = "document"
  include HeicAttachment
  include CountsTowardStorage
  include MapActivity
  map_activity :documents
  include MapFeature::Tags

  MAX_BYTES = 600.megabytes
  COMPRESSIONS = %w[pending compressed unchanged].freeze
  MAX_THUMBNAIL_BYTES = 2.megabytes
  class_attribute :compress_pdf_above, default: 5.megabytes
  class_attribute :compress_pdf_up_to, default: 100.megabytes
  # PdfCompressor gives up after 10 minutes; past this, nobody is working on it.
  COMPRESSION_STALE_AFTER = 1.hour
  PREVIEW_IMAGE_TYPES = %w[image/jpeg image/png image/webp image/gif].freeze
  ORIGINS = %w[library project_sheet form chat].freeze
  # « pending » while LibreOffice works; « failed » or « storage_full » after.
  PDF_CONVERSIONS = %w[pending failed storage_full].freeze
  # A conversion still « pending » after this was lost: it may be asked again.
  PDF_CONVERSION_STALE_AFTER = 10.minutes
  MARKDOWN_EXTENSIONS = %w[md markdown].freeze
  # Larger Markdown files are only downloaded: nobody writes a megabyte of text.
  MAX_MARKDOWN_BYTES = 1.megabyte
  # The first characters of a Markdown page shown on its library tile.
  EXCERPT_LENGTH = 200
  # Raised when the text changed since the editor read it.
  class StaleContent < StandardError; end
  KINDS = {
    "pdf" => %w[pdf],
    "image" => %w[jpg jpeg png webp gif heic heif tif tiff],
    "text" => %w[doc docx odt rtf txt md],
    "sheet" => %w[xls xlsx ods csv],
    "slides" => %w[ppt pptx odp],
    "plan" => %w[dwg dxf kml kmz gpx geojson],
    # A walk recorded with the phone (SiteVisit#attach_audio!), an interview…
    "audio" => %w[m4a mp3 wav aac ogg oga opus caf amr flac]
  }.freeze

  belongs_to :map
  belongs_to :uploaded_by, class_name: "User", optional: true
  belongs_to :project_sheet_link, optional: true
  belongs_to :content_edited_by, class_name: "User", optional: true
  # The live edits of a Markdown page written together (MapDocumentChannel).
  has_many :collab_updates, class_name: "MapDocumentCollabUpdate", dependent: :delete_all
  # An answer to one of the team's forms (Tally), filed here as Markdown.
  has_one :form_response, dependent: :nullify
  # The PDF made from this word-processor file, and the file a PDF was made from.
  belongs_to :converted_from, class_name: "MapDocument", optional: true
  has_many :pdf_copies, class_name: "MapDocument", foreign_key: :converted_from_id, inverse_of: :converted_from, dependent: :nullify
  # Notes pinned on its pages, each with its discussion (« Commenter un PDF »).
  has_many :annotations, class_name: "DocumentAnnotation", dependent: :destroy
  # The files it carried before, and the new versions proposed for it.
  has_many :versions, class_name: "MapDocumentVersion", inverse_of: :document, dependent: :destroy
  belongs_to :file_replaced_by, class_name: "User", optional: true

  has_one_attached :file do |attachable|
    attachable.variant :thumb, resize_to_limit: [ 480, 480 ], format: :jpeg, saver: { strip: true, quality: 80 }
    attachable.variant :large, resize_to_limit: [ 2000, 2000 ], format: :jpeg, saver: { strip: true, quality: 85 }
  end
  has_one_attached :thumbnail

  converts_heic :file
  before_validation :default_title
  before_create :plan_compression
  after_create_commit :compress_later, if: -> { compression == "pending" }
  after_create_commit :thumbnail_later, if: -> { preview == "pdf" }

  validates :title, presence: true, length: { maximum: 200 }
  validates :description, length: { maximum: 2000 }
  validates :origin, inclusion: { in: ORIGINS }
  validates :compression, inclusion: { in: COMPRESSIONS }, allow_nil: true
  validates :pdf_conversion, inclusion: { in: PDF_CONVERSIONS }, allow_nil: true
  validate :file_is_acceptable
  validate :thumbnail_is_acceptable
  validate :link_belongs_to_map

  scope :compression_pending, -> { where(compression: "pending") }
  scope :compression_stale, -> { compression_pending.where(updated_at: ...COMPRESSION_STALE_AFTER.ago) }
  scope :newest_first, -> { order(created_at: :desc, id: :desc) }
  scope :from_project_sheet, -> { where(origin: "project_sheet") }
  # Shown to the client in the map's deliverable (« Livrable client »); a
  # document joined to a message only once it is in the library.
  scope :in_deliverable, -> { where(in_library: true, in_deliverable: true) }

  def extension = file.attached? ? File.extname(file.filename.to_s).delete(".").downcase : nil

  def kind = KINDS.find { |_, extensions| extensions.include?(extension) }&.first || "other"

  # The library page that opens this document in its viewer, with its
  # sidebar (see MapPhoto#share_path). A file joined to a message of the
  # discussion only has none: it is not on the library's shelves.
  def share_path = in_library? ? "/maps/#{map_id}/documents?open=#{id}" : nil

  def markdown? = file.attached? && MARKDOWN_EXTENSIONS.include?(extension)

  # The text of a Markdown document that is small enough to read and edit.
  def editable_markdown? = markdown? && file.blob.byte_size <= MAX_MARKDOWN_BYTES

  def markdown_content
    return nil unless editable_markdown?
    file.download.dup.force_encoding(Encoding::UTF_8).scrub
  end

  # The first words of a Markdown page, without its syntax, for its tile in
  # the library. A form's answer shows its own fields instead. Cached by the
  # file's checksum, so the file is read once per version.
  def markdown_excerpt
    return nil unless editable_markdown? && origin != "form"
    Rails.cache.fetch([ "map_document_excerpt", file.blob.checksum ]) { self.class.plain_excerpt(markdown_content) }
  end

  # Markdown as plain words: the page's own heading (the tile shows the
  # title already), list and task marks, emphasis, links and images go.
  def self.plain_excerpt(markdown, length: EXCERPT_LENGTH)
    markdown.to_s
      .sub(/\A\s*#\s[^\n]*\n?/, "")
      .gsub(/^```.*?^```/m, " ")
      .gsub(/!\[[^\]]*\]\([^)]*\)/, " ")
      .gsub(/\[([^\]]*)\]\([^)]*\)/, '\1')
      .gsub(/^\s*([-*_])\s*(\1\s*){2,}$/, " ")
      .gsub(/^[ \t]*(\#{1,6}|>|[-*+]|\d+[.)])[ \t]+/, "")
      .gsub(/\[[ xX]\][ \t]*/, "")
      .gsub(/[*_`~|]+/, "")
      .squish.truncate(length, separator: " ").presence
  end

  # Fingerprint of the stored text: the editor sends back the one it read,
  # so a change made meanwhile (another person, the MCP) is never overwritten.
  def content_checksum = file.attached? ? file.blob.checksum : nil

  # A new Markdown document, written in Terranova.
  def self.build_markdown(map:, title:, content:, by:, tags: [])
    map.documents.new(title:, tags:, origin: "library", uploaded_by: by, content_edited_by: by, content_edited_at: Time.current).tap do |document|
      document.attach_markdown(content, filename: "#{title.to_s.parameterize.presence || "document"}.md")
    end
  end

  # Replaces the text of a Markdown document. `base` is the checksum the
  # editor read; nil skips the check (the MCP writes on its own). `live`
  # marks a save from the shared editor, whose edits are already shared:
  # every browser on the page saves what it has, and the same text twice
  # writes nothing. Any other write starts the shared editing afresh from
  # the new text (a new epoch), and the open pages reload it; a live save
  # still holding the text of an earlier epoch is refused (StaleContent).
  def replace_markdown!(content, by:, base: nil, live: false, epoch: nil)
    raise ArgumentError, "document #{id} is not Markdown" unless markdown?
    written = with_lock do
      raise StaleContent if base && base != content_checksum
      raise StaleContent if live && epoch && epoch != collab_epoch
      next false if live && OpenSSL::Digest::MD5.base64digest(content.to_s) == content_checksum
      self.content_edited_by = by
      self.content_edited_at = Time.current
      self.collab_epoch += 1 unless live
      attach_markdown(content, filename: file.filename.to_s)
      save!
      collab_updates.where.not(epoch: collab_epoch).delete_all unless live
      true
    end
    MapDocumentChannel.broadcast_to(self, { type: live ? "saved" : "reset", checksum: content_checksum, epoch: collab_epoch }) if written
    written
  end

  # The shared edits of the current epoch, for whoever joins: the Yjs
  # updates in order, merged in the browser.
  def collab_state
    rows = collab_updates.where(epoch: collab_epoch).order(:id).pluck(:id, :data)
    { epoch: collab_epoch, updates: rows.map { Base64.strict_encode64(_2) }, lastId: rows.last&.first }
  end

  # Keeps one Yjs update of the shared editing, unless the text was
  # replaced meanwhile (another epoch): then the edit is refused.
  def add_collab_update!(data, epoch:)
    return false unless epoch == reload.collab_epoch
    collab_updates.create!(data:, epoch:)
  end

  # Replaces the updates up to `last_id` with their merge (done in the
  # browser), so that joining stays quick on a long-lived document.
  def compact_collab!(merged, last_id:, epoch:)
    transaction do
      lock!
      scope = collab_updates.where(epoch:, id: ..last_id)
      next false unless epoch == collab_epoch && scope.exists?
      scope.delete_all
      collab_updates.create!(data: merged, epoch:, id: last_id)
    end
  end

  def attach_markdown(content, filename:)
    file.attach(io: StringIO.new(content.to_s), filename:, content_type: "text/markdown", identify: false)
  end

  # A word-processor file LibreOffice can turn into a PDF, on this server.
  def convertible_to_pdf? = file.attached? && OfficePdf.convertible?(extension) && OfficePdf.available?

  def pdf_conversion_pending?
    pdf_conversion == "pending" && updated_at > PDF_CONVERSION_STALE_AFTER.ago
  end

  # The latest PDF made from this file (they stay in the library until removed).
  def pdf_copy = pdf_copies.where(in_library: in_library).order(:id).last

  # Asks for a PDF of this file, made in the background by `by`. False when
  # the file cannot be converted or a conversion is already running.
  def request_pdf!(by:)
    return false unless convertible_to_pdf?
    started = with_lock do
      next false if pdf_conversion_pending?
      # The state only: an older file need not pass today's validations.
      update_columns(pdf_conversion: "pending", updated_at: Time.current)
    end
    ConvertMapDocumentToPdfJob.perform_later(self, by) if started
    !!started
  end

  # What the browser can show as is: an image (its variants), a PDF, or a
  # sound it plays (the visit recorded with the phone).
  def preview
    return nil unless file.attached?
    return "image" if PREVIEW_IMAGE_TYPES.include?(file.blob.content_type)
    return "audio" if kind == "audio" && file.blob.content_type.to_s.start_with?("audio/")
    "pdf" if file.blob.content_type == "application/pdf"
  end

  # Any file is welcome (a garden project gathers all sorts: plans, CAD
  # drawings, 3D scans, GIS layers…). Only images and PDFs, recognised by
  # their bytes (Active Storage identifies the type), are shown in the
  # browser; everything else, web pages and SVG included, is downloaded.
  # JSON for the library and the project sheet. `url` builds the file's
  # address (the map's authenticated route, or the private link's).
  def as_inertia(url:, excerpt: false)
    blob = file.attached? ? file.blob : nil
    {
      id:, title:, description:, tags:, origin:, kind:, preview:, inLibrary: in_library, inDeliverable: in_deliverable, publicPath: public_path,
      filename: blob&.filename&.to_s, contentType: blob&.content_type, byteSize: blob&.byte_size,
      compression: compression_state, originalByteSize: original_byte_size,
      createdAt: created_at.iso8601, updatedAt: updated_at.iso8601,
      uploadedBy: uploaded_by&.display_name, fromProjectLink: project_sheet_link_id.present?,
      form: (form_response&.as_inertia if origin == "form"),
      markdown: editable_markdown?,
      convertibleToPdf: convertible_to_pdf?, pdfConversion: pdf_conversion_state,
      pdfCopyId: (pdf_copy&.id if OfficePdf.convertible?(extension)), convertedFromId: converted_from_id,
      excerpt: (markdown_excerpt if excerpt),
      versionNumber: version_number, pendingVersions: pending_versions_count, versionNote: version_note, versionSource: version_source,
      fileReplacedAt: file_replaced_at&.iso8601, fileReplacedBy: file_replaced_by&.display_name,
      contentEditedAt: content_edited_at&.iso8601, contentEditedBy: content_edited_by&.display_name,
      thumbUrl: thumb_available? ? file_address(url, "thumb") : nil,
      previewUrl: preview ? file_address(url, preview == "image" ? "large" : "original") : nil,
      fileUrl: file_address(url, "original"),
      downloadUrl: file_address(url, "download")
    }
  end

  # Replaces the file with a new version (an uploaded file, a blob, or a
  # hash for `attach`), keeping everything else: id, title, tags, links.
  # The former file goes into the history with its number, author and note.
  # `thumbnail` is the first page the browser drew for a PDF; without it the
  # server draws one. Refused (ActiveRecord::RecordInvalid) when the new file
  # is too large or the map's storage is full.
  def replace_file!(attachable, by:, note: nil, source: "human", thumbnail: nil, skip_storage_quota: false)
    transaction do
      lock!
      archive_current_file!
      self.file = attachable
      unless skip_storage_quota || storage_allows_replacement?
        errors.add(:base, :storage_full, message: StorageUsage.full_message(StorageUsage.for_map(map)))
        raise ActiveRecord::RecordInvalid, self
      end
      self.thumbnail = thumbnail
      self.thumbnail_tried_at = nil
      self.compression = nil
      self.original_byte_size = nil
      self.pdf_conversion = nil
      self.version_number += 1
      self.file_replaced_by = by
      self.file_replaced_at = Time.current
      self.version_source = source
      self.version_note = note.to_s.strip.presence
      self.collab_epoch += 1
      plan_compression
      save!
      collab_updates.delete_all
    end
    compress_later if compression == "pending"
    thumbnail_later if preview == "pdf"
    MapDocumentChannel.broadcast_to(self, { type: "reset", checksum: content_checksum, epoch: collab_epoch }) if markdown?
    self
  end

  # A new file put forward for this document, shown to the editors only
  # until one of them accepts it (`accept_version!`) or declines it.
  # `addresses`: ids of notes left on the document that this version answers;
  # accepting it resolves them (ids of other documents are ignored).
  def propose_version!(attachable, by:, note: nil, source: "human", thumbnail: nil, addresses: [])
    versions.create!(map:, status: "proposed", source:, note: note.to_s.strip.presence,
      uploaded_by: by, uploaded_at: Time.current, file: attachable, thumbnail:,
      addresses_note_ids: annotations.where(id: Array(addresses)).ids)
  end

  # The proposal becomes the current file (same addresses); the former file
  # goes into the history. Its note and author come with it.
  def accept_version!(version, by:)
    raise ArgumentError, "version #{version.id} is not proposed" unless version.proposed? && version.map_document_id == id
    transaction do
      replace_file!(version.file.blob, by: version.uploaded_by || by, note: version.note, source: version.source,
        thumbnail: (version.thumbnail.blob if version.thumbnail.attached?), skip_storage_quota: true)
      resolve_notes!(version.addresses_note_ids, by:)
      version.destroy!
    end
    self
  end

  # The notes a new version answered: « Résolu », by whoever put the version
  # online, each remembering the version number that answered it.
  def resolve_notes!(ids, by:)
    return [] if ids.blank?
    annotations.open.where(id: ids).each do |note|
      note.update!(resolved_at: Time.current, resolved_by: by, resolved_in_version: version_number)
    end
  end

  def decline_version!(version, by:)
    raise ArgumentError, "version #{version.id} is not proposed" unless version.proposed? && version.map_document_id == id
    version.update!(status: "declined", decided_by: by, decided_at: Time.current)
  end

  # Brings back a file from the history as a new current version (the file
  # shown until now goes into the history too: nothing is lost).
  def restore_version!(version, by:)
    raise ArgumentError, "version #{version.id} is not past" unless version.past? && version.map_document_id == id
    replace_file!(version.file.blob, by:, note: I18n.t("documents.versions.restored_note", number: version.number),
      thumbnail: (version.thumbnail.blob if version.thumbnail.attached?), skip_storage_quota: true)
  end

  # New versions waiting for an editor's decision.
  def pending_versions_count = versions.loaded? ? versions.count(&:proposed?) : versions.proposed.count

  # Who put the current file here, and when.
  def current_file_author = file_replaced_by || uploaded_by
  def current_file_at = file_replaced_at || created_at

  # The file route's address carries the stored file's id: the browser keeps
  # the route's redirect for a few minutes (ServesMapDocuments), so once the
  # file is replaced (a new version, a compressed copy, a new thumbnail) the
  # address changes and the new file shows at once.
  def file_address(url, size)
    attachment = size == "thumb" && preview != "image" ? thumbnail : file
    address = url.call(self, size)
    return address unless attachment.attached?
    "#{address}#{address.include?("?") ? "&" : "?"}v=#{attachment.blob_id}"
  end

  # A compression lost on the way (the job was killed) reads as « unchanged »:
  # the original is there, nothing is coming.
  def compression_state
    return "unchanged" if compression == "pending" && updated_at && updated_at < COMPRESSION_STALE_AFTER.ago
    compression
  end

  # Writes « unchanged » on the compressions lost on the way (see
  # `compression_state`), the original file stays. Returns the documents.
  def self.release_stale_compressions!(scope = compression_stale)
    scope.to_a.each { |document| document.update_columns(compression: "unchanged") }
  end

  # « pending », « failed » or « storage_full »; a lost conversion reads as failed.
  def pdf_conversion_state
    return "failed" if pdf_conversion == "pending" && !pdf_conversion_pending?
    pdf_conversion
  end

  def thumb_available? = preview == "image" || thumbnail.attached?

  # The attachment and disposition behind a size of the file route.
  def served(size)
    case size
    when "thumb"
      return [ file.variant(:thumb).processed, :inline ] if preview == "image"
      [ thumbnail.attached? ? thumbnail : nil, :inline ]
    when "large"
      return [ file.variant(:large).processed, :inline ] if preview == "image"
      [ file, preview ? :inline : :attachment ]
    when "download"
      [ file, :attachment ]
    else
      [ file, preview ? :inline : :attachment ]
    end
  end

  private
    # The file shown until now, kept in the history with what was said of it.
    def archive_current_file!
      return unless file.attached?
      versions.create!(map:, status: "past", number: version_number, source: version_source || "human", note: version_note,
        uploaded_by: current_file_author, uploaded_at: current_file_at,
        file: file.blob, thumbnail: (thumbnail.blob if thumbnail.attached?), skip_storage_quota: true)
    end

    # The new file counts once more against the map's storage; the former
    # one stays counted in the history.
    def storage_allows_replacement?
      return true unless Billing.enabled?
      StorageUsage.for_map(map).allows?(attachment_changes["file"]&.blob&.byte_size)
    end

    def plan_compression
      return unless file.attached? && file.blob.content_type == "application/pdf"
      self.compression = "pending" if file.blob.byte_size > compress_pdf_above && file.blob.byte_size <= compress_pdf_up_to
    end

    def compress_later = CompressMapDocumentJob.perform_later(self)

    def thumbnail_later = MapDocumentThumbnailJob.perform_later(self)

    def default_title
      return if title.present? || !file.attached?
      self.title = File.basename(file.filename.to_s, ".*").tr("_", " ").squish.first(200)
    end

    def file_is_acceptable
      return errors.add(:base, I18n.t("documents.errors.file_missing")) unless file.attached?
      name = file.blob.filename.to_s
      if file.blob.byte_size > MAX_BYTES
        errors.add(:base, I18n.t("documents.errors.too_large", name:, max: MAX_BYTES / 1.megabyte))
      end
    end

    def thumbnail_is_acceptable
      return unless thumbnail.attached?
      blob = thumbnail.blob
      return if %w[image/jpeg image/png].include?(blob.content_type) && blob.byte_size <= MAX_THUMBNAIL_BYTES
      errors.add(:base, I18n.t("documents.errors.thumbnail"))
    end

    def link_belongs_to_map
      errors.add(:base, I18n.t("documents.errors.link_elsewhere")) if project_sheet_link && project_sheet_link.map_id != map_id
    end
end

# A note pinned on a page of a document of the map (« Commenter un PDF »),
# the way one comments a PDF in a reader: a box drawn on the page, the text
# it covers (`quote`, read from the PDF by the browser) and the discussion
# that follows it. The note is a thread like a feature's (Commentable): its
# first comment says what the note is about, the others answer it, with
# @mentions, follow and e-mails. Anyone who opens the document writes one;
# when the point is settled, someone marks it « Résolu » (`resolved_at`),
# which keeps it, folded, for the record.
#
# `rect` is the box as fractions of the page (x, y from the top left, w, h),
# so it lands on the same words at any zoom. `file_checksum` is the file the
# note was written on: once the document is replaced by a new version, the
# note stays on the version it was about.
class DocumentAnnotation < ApplicationRecord
  include Commentable

  MAX_QUOTE = 2_000

  belongs_to :map
  belongs_to :map_document
  belongs_to :author, class_name: "User"
  belongs_to :resolved_by, class_name: "User", optional: true

  normalizes :quote, with: ->(q) { q.to_s.squish.truncate(MAX_QUOTE).presence }

  before_validation :set_map_and_file, on: :create
  # Whoever added the document hears of every note on it, as in a PDF reader.
  after_create :subscribe_uploader
  validates :page, numericality: { only_integer: true, greater_than: 0 }
  validate :rect_on_the_page
  validate :document_in_map

  scope :open, -> { where(resolved_at: nil) }
  scope :resolved, -> { where.not(resolved_at: nil) }
  scope :in_reading_order, -> { order(:page, Arel.sql("(rect->>'y')::float"), :id) }

  def comment_map = map
  def comment_title = I18n.t("documents.annotations.thread_title", title: map_document.title, page:)
  # The address that opens the document on this note (e-mails, bell, MCP).
  def comment_path(anchor: nil)
    path = "/maps/#{map_id}/documents?open=#{map_document_id}&note=#{id}"
    anchor ? "#{path}##{anchor}" : path
  end

  def resolved? = resolved_at.present?

  def resolve!(user)
    update!(resolved_at: Time.current, resolved_by: user)
  end

  def reopen!
    update!(resolved_at: nil, resolved_by: nil, resolved_in_version: nil)
  end

  # Written on the file the document holds now (not on an earlier version).
  def on_current_file?
    file_checksum.nil? || file_checksum == map_document.file.blob&.checksum
  end

  # Marks it « Résolu » or opens it again: its author and the map's editors.
  def resolvable_by?(user, role) = author_id == user.id || %w[owner editor].include?(role)

  # Deletes it with its discussion: its author while nobody else answered,
  # and the map's owner.
  def deletable_by?(user, role)
    role == "owner" || (author_id == user.id && comments.visible.where.not(author_id: user.id).none?)
  end

  # The note and its discussion, as the viewer shows them. The comments come
  # from the serializer of the comments API, so answers look the same.
  def as_inertia(serializer: nil, user: nil, role: nil)
    comments = self.comments.visible.chronological.includes(:author, :agent).to_a
    {
      canResolve: (resolvable_by?(user, role) if user),
      canDelete: (deletable_by?(user, role) if user),
      id:, key: comment_key, page:, rect:, quote:,
      authorName: author.display_name, authorId: author_id,
      createdAt: created_at.iso8601,
      resolvedAt: resolved_at&.iso8601, resolvedBy: resolved_by&.display_name, resolvedInVersion: resolved_in_version,
      onCurrentFile: on_current_file?,
      body: comments.first&.body,
      replies: comments.size - 1,
      comments: serializer ? comments.map { |c| serializer.call(c) } : nil
    }.compact
  end

  # Who the first message of a new note on `document` e-mails (beside the
  # people it @mentions): shown under the box before it is written.
  def self.notified_for(document, author)
    draft = new(map: document.map, map_document: document)
    people = Collab::CommentNotifier.recipients_for(draft, author).to_a
    uploader = document.uploaded_by
    if uploader && uploader != author && uploader.comment_emails && document.map.participants.exists?(id: uploader.id)
      people |= [ uploader ]
    end
    people
  end

  private
    def subscribe_uploader
      uploader = map_document.uploaded_by
      return if uploader.nil? || uploader.id == author_id || !map.participants.exists?(id: uploader.id)
      CommentSubscription.subscribe(uploader, self)
    end

    def set_map_and_file
      self.map ||= map_document&.map
      self.file_checksum ||= map_document&.file&.attached? ? map_document.file.blob.checksum : nil
    end

    def rect_on_the_page
      values = %w[x y w h].map { |key| rect.is_a?(Hash) ? rect[key] || rect[key.to_sym] : nil }
      unless values.all? { |v| v.is_a?(Numeric) && v.finite? && v >= 0 && v <= 1 }
        return errors.add(:rect, :invalid)
      end
      self.rect = %w[x y w h].zip(values.map { |v| v.to_f.round(5) }).to_h
    end

    def document_in_map
      errors.add(:map_document, :invalid) if map_document && map && map_document.map_id != map_id
    end
end

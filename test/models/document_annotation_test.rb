require "test_helper"

class DocumentAnnotationTest < ActiveSupport::TestCase
  include ActiveJob::TestHelper
  include ActionMailer::TestHelper

  setup do
    @map = maps(:ahinvaux)
    @doc = @map.documents.new(uploaded_by: users(:michael))
    @doc.file.attach(io: file_fixture("rapport_labo.pdf").open, filename: "rapport_labo.pdf", content_type: "application/pdf")
    @doc.save!
  end

  def note(**attrs)
    @doc.annotations.create!({ author: users(:alice), page: 2, rect: { x: 0.1, y: 0.2, w: 0.5, h: 0.1 }, quote: "  Le pH  est de 6,2  " }.merge(attrs))
  end

  test "keeps the box in fractions of the page, the quote tidied and the file it was written on" do
    annotation = note
    assert_equal @map, annotation.map
    assert_equal({ "x" => 0.1, "y" => 0.2, "w" => 0.5, "h" => 0.1 }, annotation.rect)
    assert_equal "Le pH est de 6,2", annotation.quote
    assert_equal @doc.file.blob.checksum, annotation.file_checksum
    assert annotation.on_current_file?
    assert_equal "#{@doc.title}, page 2", annotation.comment_title
    assert_equal "/maps/#{@map.id}/documents?open=#{@doc.id}&note=#{annotation.id}", annotation.comment_path
  end

  test "refuses a box outside the page or a page zero" do
    refute @doc.annotations.new(author: users(:alice), page: 1, rect: { x: 1.4, y: 0, w: 0.1, h: 0.1 }).valid?
    refute @doc.annotations.new(author: users(:alice), page: 1, rect: { x: "a", y: 0, w: 0.1, h: 0.1 }).valid?
    refute @doc.annotations.new(author: users(:alice), page: 0, rect: { x: 0, y: 0, w: 0.1, h: 0.1 }).valid?
  end

  test "whoever added the document follows each note on it and hears of its first message" do
    annotation = note
    assert CommentSubscription.subscribed?(users(:michael), annotation)
    assert_equal [ users(:michael) ], DocumentAnnotation.notified_for(@doc, users(:alice))
    assert_equal [], DocumentAnnotation.notified_for(@doc, users(:michael))
    perform_enqueued_jobs { annotation.comments.create!(author: users(:alice), body: "Ce pH me semble bas") }
    mail = ActionMailer::Base.deliveries.last
    assert_equal [ users(:michael).email_address ], mail.to
    assert_includes mail.text_part.body.to_s, "/maps/#{@map.id}/documents?open=#{@doc.id}&note=#{annotation.id}#comment-"
  end

  test "resolve and reopen; who may resolve and delete" do
    annotation = note
    assert annotation.resolvable_by?(users(:alice), "viewer")
    assert annotation.resolvable_by?(users(:michael), "owner")
    annotation.resolve!(users(:michael))
    assert annotation.resolved?
    assert_equal users(:michael), annotation.resolved_by
    annotation.reopen!
    refute annotation.resolved?

    assert annotation.deletable_by?(users(:alice), "viewer")
    annotation.comments.create!(author: users(:michael), body: "D'accord")
    refute annotation.deletable_by?(users(:alice), "viewer")
    assert annotation.deletable_by?(users(:michael), "owner")
  end

  test "a new version of the file leaves the note on the earlier one" do
    annotation = note
    annotation.update_columns(file_checksum: "older")
    refute annotation.reload.on_current_file?
  end

  test "goes with its document and its discussion" do
    annotation = note
    annotation.comments.create!(author: users(:alice), body: "À revoir")
    assert_difference -> { Comment.count } => -1, -> { DocumentAnnotation.count } => -1 do
      @doc.destroy!
    end
  end

  test "a proposed version keeps only this document's notes, resolves them once accepted, and reopening forgets the version" do
    mine = note
    done = note(page: 1)
    done.resolve!(users(:alice))
    other = @map.documents.new(uploaded_by: users(:michael))
    other.file.attach(io: file_fixture("rapport_labo.pdf").open, filename: "autre.pdf", content_type: "application/pdf")
    other.save!
    stranger = other.annotations.create!(author: users(:alice), page: 1, rect: { x: 0, y: 0, w: 0.2, h: 0.1 })

    version = @doc.propose_version!({ io: file_fixture("rapport_labo.pdf").open, filename: "v2.pdf", content_type: "application/pdf" },
      by: users(:michael), addresses: [ mine.id, done.id, stranger.id ])
    assert_equal [ mine.id, done.id ].sort, version.addresses_note_ids.sort
    assert_equal [ mine.id, done.id ].sort, version.as_inertia(url: ->(*) { "/x" })[:addressesNoteIds].sort

    @doc.accept_version!(version, by: users(:michael))
    assert_equal 2, mine.reload.resolved_in_version
    assert_equal users(:michael), mine.resolved_by
    assert_nil done.reload.resolved_in_version, "a note resolved before keeps who resolved it"
    assert_equal 2, mine.as_inertia[:resolvedInVersion]
    mine.reopen!
    assert_nil mine.reload.resolved_in_version
  end
end

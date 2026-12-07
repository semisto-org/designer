require "test_helper"

class Maps::DocumentAnnotationsControllerTest < ActionDispatch::IntegrationTest
  include ActiveJob::TestHelper

  setup do
    @map = maps(:ahinvaux)
    @doc = @map.documents.new(uploaded_by: users(:michael))
    @doc.file.attach(io: file_fixture("rapport_labo.pdf").open, filename: "rapport_labo.pdf", content_type: "application/pdf")
    @doc.save!
    @base = "/maps/#{@map.id}/documents/#{@doc.id}/annotations"
  end

  def note_params(body: "Le pH me semble bas, à vérifier sur le terrain")
    { annotation: { page: 1, rect: { x: 0.1, y: 0.25, w: 0.6, h: 0.08 }, quote: "pH : 6,2", body: } }
  end

  test "a viewer pins a note with its first message; the document's owner follows it" do
    sign_in_as users(:alice)
    assert_difference -> { DocumentAnnotation.count } => 1, -> { Comment.count } => 1 do
      post @base, params: note_params, as: :json
    end
    assert_response :created
    note = response.parsed_body
    assert_equal 1, note["page"]
    assert_equal "pH : 6,2", note["quote"]
    assert_equal "Le pH me semble bas, à vérifier sur le terrain", note["body"]
    assert_equal 0, note["replies"]
    assert note["canResolve"]
    assert note["canDelete"]
    annotation = DocumentAnnotation.find(note["id"])
    assert CommentSubscription.subscribed?(users(:michael), annotation)

    get @base, as: :json
    assert_response :success
    body = response.parsed_body
    assert_equal [ note["id"] ], body["annotations"].map { _1["id"] }
    assert_equal [ "Le pH me semble bas, à vérifier sur le terrain" ], body["annotations"].sole["comments"].map { _1["body"] }
    assert_equal [ users(:michael).display_name ], body["notified"]
  end

  test "answers go through the comments API and the owner resolves the note" do
    annotation = @doc.annotations.create!(author: users(:alice), page: 1, rect: { x: 0, y: 0, w: 0.5, h: 0.1 })
    annotation.comments.create!(author: users(:alice), body: "Faut-il le chiffre de 2025 ?")
    sign_in_as users(:michael)
    post map_comments_path(@map), params: { comment: { body: "Oui, je corrige", commentable_type: "DocumentAnnotation", commentable_id: annotation.id } }, as: :json
    assert_response :created
    assert_equal 2, annotation.comments.count

    patch "#{@base}/#{annotation.id}", params: { annotation: { resolved: true } }, as: :json
    assert_response :success
    assert response.parsed_body["resolvedAt"]
    assert_equal users(:michael).display_name, response.parsed_body["resolvedBy"]
    assert_equal 1, response.parsed_body["replies"]

    patch "#{@base}/#{annotation.id}", params: { annotation: { resolved: false } }, as: :json
    assert_nil annotation.reload.resolved_at
  end

  test "a viewer resolves only their own note and deletes it only while nobody answered" do
    mine = @doc.annotations.create!(author: users(:alice), page: 1, rect: { x: 0, y: 0, w: 0.5, h: 0.1 })
    theirs = @doc.annotations.create!(author: users(:michael), page: 1, rect: { x: 0, y: 0.5, w: 0.5, h: 0.1 })
    sign_in_as users(:alice)
    patch "#{@base}/#{theirs.id}", params: { annotation: { resolved: true } }, as: :json
    assert_response :forbidden
    patch "#{@base}/#{mine.id}", params: { annotation: { resolved: true } }, as: :json
    assert_response :success

    mine.comments.create!(author: users(:michael), body: "Vu")
    delete "#{@base}/#{mine.id}", as: :json
    assert_response :forbidden
    delete "#{@base}/#{theirs.id}", as: :json
    assert_response :forbidden
  end

  test "a box outside the page is refused; someone outside the map gets nothing" do
    sign_in_as users(:alice)
    post @base, params: { annotation: { page: 1, rect: { x: 2, y: 0, w: 0.1, h: 0.1 }, body: "?" } }, as: :json
    assert_response :unprocessable_entity
    post @base, params: { annotation: { page: 1, rect: { x: 0, y: 0, w: 0.1, h: 0.1 }, body: "" } }, as: :json
    assert_response :unprocessable_entity
    assert_equal 0, DocumentAnnotation.count

    sign_in_as users(:bob)
    get @base, as: :json
    assert_response :not_found
  end

  test "a document joined to a message, out of the library, takes no note" do
    @doc.update!(in_library: false, origin: "chat")
    sign_in_as users(:michael)
    post @base, params: note_params, as: :json
    assert_response :not_found
  end

  test "the note's thread shows among the map's discussions with its address" do
    annotation = @doc.annotations.create!(author: users(:alice), page: 3, rect: { x: 0, y: 0, w: 0.5, h: 0.1 })
    annotation.comments.create!(author: users(:alice), body: "Page 3 à revoir")
    sign_in_as users(:michael)
    get threads_map_comments_path(@map), as: :json
    row = response.parsed_body["threads"].find { _1["type"] == "DocumentAnnotation" }
    assert_equal "#{@doc.title}, page 3", row["title"]
    assert_equal "/maps/#{@map.id}/documents?open=#{@doc.id}&note=#{annotation.id}", row["url"]
    assert row["unread"]
  end
end

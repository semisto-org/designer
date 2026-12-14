require "test_helper"
require_relative "../test_helpers/first_hour_test_helper"

class FeedbacksControllerTest < ActionDispatch::IntegrationTest
  include ActionMailer::TestHelper
  include FirstHourTestHelper

  test "requires sign in" do
    post feedback_path, params: { feedback: { message: "Bonjour" } }, as: :json
    assert_response :unauthorized
    assert_equal 0, Feedback.count
  end

  test "keeps the words, the page and the map, and writes to Semisto" do
    sign_in_as users(:alice)
    map = maps(:ahinvaux)
    assert_enqueued_emails 1 do
      post feedback_path, params: { feedback: { message: "Je cherche le contour", path: "/maps/#{map.id}", map_id: map.id, wants_call: true, sentry_replay_id: REPLAY_ID } }, as: :json
    end
    assert_response :created
    feedback = Feedback.last
    assert_equal users(:alice), feedback.user
    assert_equal "Je cherche le contour", feedback.message
    assert_equal "/maps/#{map.id}", feedback.path
    assert_equal map, feedback.map
    assert feedback.wants_call
    assert_equal REPLAY_ID, feedback.sentry_replay_id
  end

  test "a map the person cannot open is left out" do
    sign_in_as users(:bob)
    post feedback_path, params: { feedback: { message: "Hum", map_id: maps(:ahinvaux).id } }, as: :json
    assert_response :created
    assert_nil Feedback.last.map
  end

  test "an empty message is refused" do
    sign_in_as users(:alice)
    post feedback_path, params: { feedback: { message: "  " } }, as: :json
    assert_response :unprocessable_entity
    assert_equal 0, Feedback.count
  end

  test "an admin signed in as someone cannot write in their name" do
    sign_in_as User.create!(email_address: "staff@example.org", name: "Staff", admin: true)
    post admin_user_impersonation_path(users(:alice)), params: { motive: "request", motive_note: "Asked for help by e-mail" }
    post feedback_path, params: { feedback: { message: "Test" } }, as: :json
    assert_equal 0, Feedback.count
  end

  test "keeps an annotated screenshot and the browser's context" do
    sign_in_as users(:alice)
    screenshot = fixture_file_upload("plant.png", "image/png")
    post feedback_path, params: { feedback: {
      message: "Le bouton est caché", path: "/maps", screenshot:,
      context: { viewport: "1280×800", language: "fr-BE", user_agent: "Safari", secret: "dropped" }
    } }
    assert_response :created
    feedback = Feedback.last
    assert feedback.screenshot.attached?
    assert_equal "image/png", feedback.screenshot.blob.content_type
    assert_equal({ "viewport" => "1280×800", "language" => "fr-BE", "user_agent" => "Safari" }, feedback.context)
  end

  test "a screenshot that is not an image is refused" do
    sign_in_as users(:alice)
    post feedback_path, params: { feedback: { message: "Hum", screenshot: fixture_file_upload("notes.txt", "image/png") } }
    assert_response :unprocessable_entity
    assert_equal 0, Feedback.count
  end

  test "« Mes retours » lists the person's own feedback with its status and Semisto's answer" do
    mine = users(:alice).feedbacks.create!(message: "Le contour ?", status: "done", reply: "C'est réglé.")
    users(:bob).feedbacks.create!(message: "Pas à Alice")
    sign_in_as users(:alice)
    get feedbacks_path, headers: inertia_headers
    assert_response :success
    body = response.parsed_body
    assert_equal "feedbacks/index", body["component"]
    row = body["props"]["feedbacks"].sole
    assert_equal mine.id, row["id"]
    assert_equal "done", row["status"]
    assert_equal "C'est réglé.", row["reply"]
  end

  test "« Aller l'essayer » takes it off the bell and opens where it was written" do
    feedback = users(:alice).feedbacks.create!(message: "Le plan", path: "/maps/#{maps(:ahinvaux).id}?panel=print")
    feedback.update_columns(status: "done", shipped_at: Time.current)
    sign_in_as users(:alice)
    get "/notifications", as: :json
    assert_equal feedback.id, response.parsed_body["shipped"].sole["id"]
    assert_equal 1, response.parsed_body["total"]

    get try_feedback_path(feedback)
    assert_redirected_to "/maps/#{maps(:ahinvaux).id}?panel=print"
    assert feedback.reload.shipped_seen_at
    get "/notifications", as: :json
    assert_empty response.parsed_body["shipped"]

    get "/feedback", headers: inertia_headers
    row = response.parsed_body.dig("props", "feedbacks").sole
    assert_equal "/feedback/#{feedback.id}/try", row["tryUrl"]
  end

  test "someone else's feedback cannot be opened" do
    feedback = users(:bob).feedbacks.create!(message: "Bravo")
    sign_in_as users(:alice)
    get try_feedback_path(feedback)
    assert_response :not_found
  end

  test "keeps the files joined besides the screenshot, and lists them for the person" do
    sign_in_as users(:alice)
    assert_enqueued_emails 1 do
      post feedback_path, params: { feedback: { message: "Voici le terrain et le PDF", files: [
        fixture_file_upload("terrain.jpg", "image/jpeg"),
        fixture_file_upload("terrain.mp4", "video/mp4"),
        fixture_file_upload("analyse_sol.pdf", "application/pdf"),
        fixture_file_upload("plan_de_plantation.docx", "application/octet-stream")
      ] } }
    end
    assert_response :created
    feedback = Feedback.last
    assert_equal %w[terrain.jpg terrain.mp4 analyse_sol.pdf plan_de_plantation.docx], feedback.files.map { _1.filename.to_s }
    assert_equal "application/vnd.openxmlformats-officedocument.wordprocessingml.document", feedback.files.last.content_type
    refute feedback.screenshot.attached?

    get feedbacks_path, headers: inertia_headers
    files = response.parsed_body["props"]["feedbacks"].sole["files"]
    assert_equal [ true, false, false, false ], files.map { _1["preview"] }
    assert_equal "video/mp4", files.second["contentType"]
    assert files.all? { _1["url"].start_with?("/rails/active_storage/") }
  end

  test "a file that is a page or a program is refused, whatever its name says" do
    sign_in_as users(:alice)
    page = Rack::Test::UploadedFile.new(StringIO.new("<!DOCTYPE html><html><script>alert(1)</script></html>"), "image/jpeg", original_filename: "photo.html")
    post feedback_path, params: { feedback: { message: "Hum", files: [ page ] } }
    assert_response :unprocessable_entity
    assert_match "photo.html", response.parsed_body["message"]
    assert_equal 0, Feedback.count
  end

  test "no more than six files" do
    sign_in_as users(:alice)
    post feedback_path, params: { feedback: { message: "Beaucoup", files: Array.new(Feedback::FILE_LIMIT + 1) { fixture_file_upload("plant.png", "image/png") } } }
    assert_response :unprocessable_entity
    assert_equal 0, Feedback.count
  end

  test "a file too heavy is refused by the model" do
    feedback = users(:alice).feedbacks.new(message: "Lourd")
    feedback.files.attach(io: file_fixture("plant.png").open, filename: "plant.png", content_type: "image/png")
    feedback.files.first.blob.byte_size = Feedback::FILE_MAX_BYTES + 1
    refute feedback.valid?
    assert_match "plant.png", feedback.errors.full_messages.to_sentence
  end
end

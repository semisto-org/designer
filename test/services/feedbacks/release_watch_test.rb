require "test_helper"

class Feedbacks::ReleaseWatchTest < ActiveSupport::TestCase
  include ActionMailer::TestHelper
  include ActiveJob::TestHelper

  API = "https://api.github.com/repos/semisto-org/designer".freeze

  setup do
    @feedback = users(:alice).feedbacks.create!(message: "Le plan est illisible", path: "/maps/#{maps(:ahinvaux).id}", map: maps(:ahinvaux))
    @other = users(:bob).feedbacks.create!(message: "Bravo")
    Deployment.create!(commit: "aaa111", checked_at: 1.day.ago)
  end

  test "a deploy whose pull request names a feedback ships it, with its sentence, once" do
    stub_request(:get, "#{API}/compare/aaa111...bbb222").to_return(json(commits: [
      { sha: "c1", commit: { message: "Plan PDF at scale (#580)\n\n* Numbers readable\n\nFeedback: #{@feedback.id}" } },
      { sha: "bbb222", commit: { message: "Fix a typo (#581)" } }
    ]))
    stub_request(:get, "#{API}/pulls/580").to_return(json(body: "Eric's points.\n\nFeedback-fr: Chaque numéro se lit sur papier.\nFeedback-nl: Elk nummer is leesbaar op papier."))
    stub_request(:get, "#{API}/pulls/581").to_return(json(body: nil))

    shipped = nil
    assert_enqueued_emails(1) { shipped = Feedbacks::ReleaseWatch.run(commit: "bbb222") }
    assert_equal [ @feedback ], shipped
    @feedback.reload
    assert_equal "done", @feedback.status
    assert @feedback.shipped_at
    assert_equal "bbb222", @feedback.shipped_commit
    assert_equal "Chaque numéro se lit sur papier.", @feedback.what_changed(:fr)
    assert_equal "Elk nummer is leesbaar op papier.", @feedback.what_changed(:nl)
    assert_equal "received", @other.reload.status
    deployment = Deployment.find_by!(commit: "bbb222")
    assert_equal "aaa111", deployment.previous_commit
    assert_equal [ @feedback.id ], deployment.feedback_ids

    assert_no_enqueued_emails { assert_empty Feedbacks::ReleaseWatch.run(commit: "bbb222") }
  end

  test "one commit answers two feedbacks: each author reads their own sentence" do
    message = "Labels and plan (#612)\n\nFeedback: #{@feedback.id}\nFeedback-fr: Les étiquettes s'impriment.\n\nFeedback: #{@other.id}\nFeedback-fr: Le plan descend au 1:20."
    stub_request(:get, "#{API}/compare/aaa111...bbb222").to_return(json(commits: [ { sha: "bbb222", commit: { message: } } ]))
    stub_request(:get, "#{API}/pulls/612").to_return(json(body: message))

    Feedbacks::ReleaseWatch.run(commit: "bbb222")
    assert_equal "Les étiquettes s'impriment.", @feedback.reload.what_changed(:fr)
    assert_equal "Le plan descend au 1:20.", @other.reload.what_changed(:fr)
  end

  test "GitHub out of reach: nothing remembered, the next run tries again" do
    stub_request(:get, "#{API}/compare/aaa111...bbb222").to_return(status: 502)
    assert_empty Feedbacks::ReleaseWatch.run(commit: "bbb222")
    assert_not Deployment.exists?(commit: "bbb222")
    assert_equal "received", @feedback.reload.status
  end

  test "no commit, or turned off: nothing is read" do
    assert_empty Feedbacks::ReleaseWatch.run(commit: nil)
    ENV["FEEDBACK_RELEASES"] = "off"
    assert_empty Feedbacks::ReleaseWatch.run(commit: "bbb222")
  ensure
    ENV.delete("FEEDBACK_RELEASES")
  end

  test "the first deploy ever reads its own commit" do
    Deployment.delete_all
    stub_request(:get, "#{API}/commits/ccc333").to_return(json(sha: "ccc333", commit: { message: "Fix\n\nFeedback: #{@other.id}" }))
    assert_equal [ @other ], Feedbacks::ReleaseWatch.run(commit: "ccc333")
  end

  private
    def json(data) = { status: 200, body: data.to_json, headers: { "Content-Type" => "application/json" } }
end

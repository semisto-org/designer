require "test_helper"
require_relative "../../test_helpers/teams_test_helper"

class Internships::ImportMySemistoTest < ActiveSupport::TestCase
  include ActionMailer::TestHelper

  setup do
    @team = make_team("Design Labs", admin: users(:michael))
    @rows = [
      { "email" => "Ancienne@Example.org", "name" => "Léa Ancienne", "city" => "Ciney", "latitude" => 50.29, "longitude" => 5.09,
        "presentation" => "<p>Formée en 2025.</p><p>J'aime greffer &amp; tailler.</p>", "locale" => "nl", "since" => "2026-10-28T10:00:00+01:00" },
      { "email" => users(:bob).email_address, "name" => "Bob", "city" => "Namur", "latitude" => 50.46, "longitude" => 4.87 },
      { "email" => users(:michael).email_address, "name" => "Michael", "city" => "Yvoir" },
      { "email" => "sansville@example.org", "name" => "Sans ville", "city" => "" }
    ]
  end

  test "a dry run writes nothing" do
    result = Internships::ImportMySemisto.new(@team, @rows, dry_run: true).call
    assert_equal 2, result.imported.size
    assert_equal 0, @team.internship_candidacies.count
  end

  test "imports with an account or waiting for one, and skips members and people without a town" do
    result = Internships::ImportMySemisto.new(@team, @rows).call
    assert_equal [ "already a member of the team", "no town" ], result.skipped.map { _1[:reason] }

    lea = @team.internship_candidacies.find_by!(email: "ancienne@example.org")
    assert_nil lea.user
    assert_equal "my_semisto", lea.source
    assert_equal "interested", lea.status
    assert_equal "Formée en 2025.\nJ'aime greffer & tailler.", lea.presentation
    assert_equal Date.new(2026, 10, 28), lea.created_at.to_date
    assert lea.located?

    assert_equal users(:bob), @team.internship_candidacies.find_by!(email: users(:bob).email_address).user
  end

  test "running twice leaves the pool as it is" do
    Internships::ImportMySemisto.new(@team, @rows).call
    @team.internship_candidacies.first.update!(status: "contacted")
    result = Internships::ImportMySemisto.new(@team, @rows).call
    assert_empty result.imported
    assert_equal 2, @team.internship_candidacies.count
    assert @team.internship_candidacies.exists?(status: "contacted")
  end

  test "sends the claim e-mail in the person's language" do
    assert_enqueued_emails 2 do
      result = Internships::ImportMySemisto.new(@team, @rows, send_claims: true).call
      assert_equal 2, result.emailed
    end
    perform_enqueued_jobs
    mail = ActionMailer::Base.deliveries.find { _1.to.include?("ancienne@example.org") }
    assert_includes mail.subject, "Semisto Terranova"
    assert_includes mail.subject, "wacht"
  end

  test "the person who signs up later takes the imported card" do
    Internships::ImportMySemisto.new(@team, @rows).call
    user = User.create!(email_address: "ancienne@example.org", name: "Léa")
    assert_equal user, @team.internship_candidacies.find_by!(email: "ancienne@example.org").user
  end
end

class InternshipsRakeTest < ActiveSupport::TestCase
  setup do
    Rails.application.load_tasks unless Rake::Task.task_defined?("internships:import_my_semisto")
    @team = make_team("Design Labs", admin: users(:michael))
  end

  test "reads the base64 line and imports only with CONFIRM=1" do
    data = Base64.strict_encode64(JSON.dump([ { email: "lea@example.org", name: "Léa", city: "Ciney" } ]))
    task = Rake::Task["internships:import_my_semisto"]
    with_env("TEAM" => @team.slug, "DATA" => data) do
      assert_output(/Would import 1/) { task.reenable; task.invoke }
      assert_equal 0, @team.internship_candidacies.count
    end
    with_env("TEAM" => @team.slug, "DATA" => data, "CONFIRM" => "1") do
      assert_output(/Imported 1/) { task.reenable; task.invoke }
      assert_equal "Léa", @team.internship_candidacies.sole.name
    end
  end

  private
    def with_env(vars)
      old = vars.keys.to_h { [ _1, ENV[_1] ] }
      vars.each { ENV[_1] = _2 }
      yield
    ensure
      old.each { ENV[_1] = _2 }
    end
end

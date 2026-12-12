require "test_helper"
require_relative "../test_helpers/first_hour_test_helper"

class FeedbackMailerTest < ActionMailer::TestCase
  include FirstHourTestHelper

  test "received: to Semisto, replying to the person, with the page, the map, the call and the replay" do
    map = maps(:ahinvaux)
    feedback = users(:alice).feedbacks.create!(message: "Le bouton <b>Contour</b> est introuvable", path: "/maps/#{map.id}", map:, wants_call: true, sentry_replay_id: replay_id(5))
    mail = with_replay_env("SENTRY_ORG" => "semisto") { FeedbackMailer.received(feedback).tap(&:deliver_now) }

    assert_equal [ Billing.contact_email ], mail.to
    assert_equal [ "alice@example.org" ], mail.reply_to
    assert_equal "Un retour sur Terranova de Alice", mail.subject
    text = mail.text_part.body.to_s
    [ "Alice (alice@example.org) a écrit depuis http://example.com/maps/#{map.id}", "Le bouton <b>Contour</b> est introuvable",
      "Carte : Domaine d'Ahinvaux (http://example.com/maps/#{map.id})", "veut bien qu'on l'appelle",
      "https://semisto.sentry.io/replays/#{replay_id(5)}/", "http://example.com/admin/first-hours" ].each do |fragment|
      assert_includes text, fragment
    end
    html = mail.html_part.body.to_s
    assert_includes html, "&lt;b&gt;Contour&lt;/b&gt;"
    assert_includes html, "href=\"http://example.com/maps/#{map.id}\""
  end

  test "received: carries the annotated screenshot" do
    feedback = users(:alice).feedbacks.create!(message: "Ici")
    feedback.screenshot.attach(io: file_fixture("plant.png").open, filename: "capture.png", content_type: "image/png")
    mail = FeedbackMailer.received(feedback).tap(&:deliver_now)
    assert_equal [ "capture-#{feedback.id}.png" ], mail.attachments.map(&:filename)
    assert_includes mail.text_part.body.to_s, "capture annotée est jointe"
  end

  test "received: lists the joined files with a link to each, without carrying them" do
    feedback = users(:alice).feedbacks.create!(message: "Le PDF ne s'ouvre pas")
    feedback.files.attach(io: file_fixture("analyse_sol.pdf").open, filename: "analyse_sol.pdf", content_type: "application/pdf")
    mail = FeedbackMailer.received(feedback).tap(&:deliver_now)
    assert_empty mail.attachments
    text = mail.text_part.body.to_s
    assert_includes text, "analyse_sol.pdf"
    assert_match %r{http://example.com/rails/active_storage/blobs/\S+/analyse_sol.pdf}, text
    assert_includes mail.html_part.body.to_s, "analyse_sol.pdf"
  end

  test "answered: to the author, with the status, the reply and a link to « Mes retours »" do
    admin = User.create!(email_address: "staff@example.org", name: "Staff", admin: true)
    feedback = users(:alice).feedbacks.create!(message: "Le bouton est caché", status: "done", reply: "Il est revenu en haut.", handled_by: admin)
    mail = FeedbackMailer.answered(feedback).tap(&:deliver_now)
    assert_equal [ "alice@example.org" ], mail.to
    assert_equal [ Billing.contact_email ], mail.reply_to
    assert_equal "Ton retour sur Terranova : c'est en ligne", mail.subject
    text = mail.text_part.body.to_s
    [ "réglé et en ligne", "Le bouton est caché", "La réponse de Staff", "Il est revenu en haut.", "http://example.com/feedback" ].each { assert_includes text, _1 }
  end

  test "shipped: short, what changed, a link to try it on the map, in the author's language" do
    feedback = users(:alice).feedbacks.create!(message: "Le plan est illisible", map: maps(:ahinvaux), path: "/maps/#{maps(:ahinvaux).id}")
    feedback.update_columns(status: "done", shipped_at: Time.current, shipped_note: { "fr" => "Chaque numéro se lit sur papier.", "nl" => "Elk nummer is leesbaar op papier." })
    mail = FeedbackMailer.shipped(feedback).tap(&:deliver_now)
    assert_equal [ "alice@example.org" ], mail.to
    assert_equal "Ton retour est en ligne : va l'essayer", mail.subject
    text = mail.text_part.body.to_s
    [ "Chaque numéro se lit sur papier.", "Le plan est illisible", "http://example.com/feedback/#{feedback.id}/try", "Domaine d'Ahinvaux" ].each { assert_includes text, _1 }

    users(:alice).update!(locale: "nl")
    mail = FeedbackMailer.shipped(feedback.reload).tap(&:deliver_now)
    assert_equal "Je feedback is online: ga het uitproberen", mail.subject
    assert_includes mail.text_part.body.to_s, "Elk nummer is leesbaar op papier."
  end
end

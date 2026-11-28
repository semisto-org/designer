require "test_helper"
require_relative "../test_helpers/drone_test_helper"

# Every e-mail speaks its recipient's language (ApplicationMailer#process),
# whatever the language of the request or job that sends it.
class RecipientLocaleTest < ActionMailer::TestCase
  include DroneTestHelper

  test "a Dutch-speaking recipient gets the e-mail in Dutch, subject, body and layout" do
    users(:michael).update!(locale: "nl")
    map = maps(:ahinvaux)
    mail = DroneMailer.view_ready(aerial_view(map, plan_purchase: drone_order(users(:michael))))

    assert_equal I18n.t("drone_mailer.view_ready.subject", locale: :nl), mail.subject
    assert_includes mail.text_part.body.to_s, "mei 2027"
    assert_includes mail.html_part.body.to_s, '<html lang="nl">'
    assert_equal :fr, I18n.locale
  end

  test "a French-speaking recipient gets French even when the sender works in Dutch" do
    map = maps(:ahinvaux)
    view = aerial_view(map, plan_purchase: drone_order(users(:michael)))
    mail = I18n.with_locale(:nl) { DroneMailer.view_ready(view).tap(&:subject) }

    assert_equal "Ta vue drone est sur ta carte", mail.subject
    assert_includes mail.html_part.body.to_s, '<html lang="fr">'
  end

  test "an address with no account keeps the sender's language" do
    I18n.with_locale(:nl) do
      assert_nil ApplicationMailer.new.send(:recipient_locale)
    end
  end
end

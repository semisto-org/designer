require "test_helper"

class InvoicingMailerTest < ActionMailer::TestCase
  # After the launch offer: invoices carry the plain yearly prices.
  setup { travel_to Time.zone.local(2027, 2, 1) }

  setup do
    @user = users(:bob)
    @request = @user.invoice_requests.create!(
      organization_name: "Administration communale de Yvoir", billing_address: "Rue de l'Hôtel de Ville 1\n5530 Yvoir",
      billing_email: "compta@yvoir.be", company_number: "BE0207360311", purchase_order: "BC-2026-042", plan_key: "bureau",
      message: "Merci de mentionner le service Environnement"
    )
  end

  test "request_received: to Semisto, reply to the requester, with every detail and the staff screen" do
    mail = InvoicingMailer.request_received(@request)
    assert_equal [ "designer@semisto.org" ], mail.to
    assert_equal [ "bob@example.org" ], mail.reply_to
    assert_equal "Demande de facture : Administration communale de Yvoir (Team)", mail.subject
    text = mail.text_part.body.to_s
    [ "Bob (bob@example.org) demande à payer sur facture.", "5530 Yvoir", "BE0207360311", "compta@yvoir.be", "BC-2026-042",
      "Team, pour un an", "1 290 €, TVA comprise", "service Environnement", "http://example.com/admin/invoice-requests" ].each do |fragment|
      assert_includes text, fragment
    end
    assert_includes mail.html_part.body.to_s, "Ouvrir les demandes de facture"
  end

  test "request_received honours SEMISTO_CONTACT_EMAIL" do
    original = ENV["SEMISTO_CONTACT_EMAIL"]
    ENV["SEMISTO_CONTACT_EMAIL"] = "facturation@semisto.org"
    assert_equal [ "facturation@semisto.org" ], InvoicingMailer.request_received(@request).to
  ensure
    original ? ENV["SEMISTO_CONTACT_EMAIL"] = original : ENV.delete("SEMISTO_CONTACT_EMAIL")
  end

  test "request_confirmation: to the requester, with the recap, where the invoice goes, and the purchase order" do
    mail = InvoicingMailer.request_confirmation(@request)
    assert_equal [ "bob@example.org" ], mail.to
    assert_equal "Ta demande de facture pour Semisto Terranova", mail.subject
    text = mail.text_part.body.to_s
    assert_includes text, "Bonjour Bob,"
    assert_includes text, "« Administration communale de Yvoir »"
    assert_includes text, "La facture sera envoyée à compta@yvoir.be, payable par virement sous 30 jours."
    assert_includes text, "bon de commande n° BC-2026-042"
    assert_includes text, "http://example.com/billing"
    assert_includes mail.html_part.body.to_s, "Suivre ma demande"
  end

  test "plan_activated: the plan and its dates" do
    grant = @request.activate!(starts_at: Time.zone.local(2026, 10, 4))
    mail = InvoicingMailer.plan_activated(grant)
    assert_equal [ "bob@example.org" ], mail.to
    assert_equal "Ta formule Team est activée", mail.subject
    assert_includes mail.text_part.body.to_s, "du 4 octobre 2026 au 4 octobre 2027, réglée sur facture"
    assert_includes mail.text_part.body.to_s, "http://example.com/maps"
  end

  test "plan_gifted: the plan, what it opens, its last day and the admin's word" do
    admin = User.create!(email_address: "staff@example.org", name: "Camille", admin: true)
    grant = users(:bob).plan_grants.create!(plan_key: "atelier", starts_at: Time.zone.local(2026, 12, 22, 10),
      ends_at: Time.zone.local(2027, 3, 22), granted_by: admin)
    mail = InvoicingMailer.plan_gifted(grant, "Merci pour tes retours")
    assert_equal [ "bob@example.org" ], mail.to
    assert_equal "Semisto t'offre la formule Pro", mail.subject
    text = mail.text_part.body.to_s
    assert_includes text, "la formule Pro jusqu'au 21 mars 2027"
    assert_includes text, "jusqu'à 6 cartes actives et 20 Go"
    assert_includes text, "Un mot de Camille :"
    assert_includes text, "Merci pour tes retours"
    assert_includes mail.html_part.body.to_s, "http://example.com/maps"
    assert_not_includes InvoicingMailer.plan_gifted(grant).text_part.body.to_s, "Un mot"
  end

  test "grant_reminder: when the plan ends and how to ask for the next invoice" do
    grant = @request.activate!(starts_at: Time.zone.local(2026, 10, 4))
    mail = InvoicingMailer.grant_reminder(grant, "d30")
    assert_equal "Ta formule Semisto Terranova se termine le 4 octobre 2027", mail.subject
    text = mail.text_part.body.to_s
    assert_includes text, "Ta formule Team, réglée sur facture, est valable jusqu'au 4 octobre 2027"
    assert_includes text, "http://example.com/billing/invoice?plan=bureau"
    assert_match "Plus que 7 jours", InvoicingMailer.grant_reminder(grant, "d7").subject
    assert_equal "Ta formule Semisto Terranova est arrivée à échéance", InvoicingMailer.grant_reminder(grant, "expired").subject
    assert_includes InvoicingMailer.grant_reminder(grant, "expired").text_part.body.to_s, "Ta première carte reste entièrement modifiable"
  end

  test "grant_reminder: a plan Semisto gave points to the plans, not to an invoice" do
    grant = users(:alice).plan_grants.create!(plan_key: "yearly", starts_at: Time.zone.local(2026, 10, 19), ends_at: Time.zone.local(2027, 4, 1))
    text = InvoicingMailer.grant_reminder(grant, "d30").text_part.body.to_s
    assert_includes text, "Ta formule Home, offerte par Semisto, est valable jusqu'au 1 avril 2027"
    assert_includes text, "Voir les formules : http://example.com/tarifs"
    assert_not_includes text, "facture"
  end
end

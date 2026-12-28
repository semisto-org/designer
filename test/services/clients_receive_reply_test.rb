require "mail"

require "test_helper"
require_relative "../test_helpers/client_channel_test_helper"

# E-mail answers of the clients: what they typed, their files, and nothing else.
class ClientsReceiveReplyTest < ActiveSupport::TestCase
  include ClientChannelTestHelper
  include ActionMailer::TestHelper

  setup do
    @map = maps(:ahinvaux)
    @guest = invite_client(@map)
    @channel = @guest.client_channel
  end

  def receive(to: nil, **headers, &block)
    guest = @guest
    mail = Mail.new do
      from "claire@example.org"
      to to || Clients::ReplyAddress.for(guest)
      subject "Re: Michael t'écrit"
    end
    mail.message_id = "<a1@mail.example.org>"
    block&.call(mail)
    headers.each { |name, value| mail.header[name.to_s.tr("_", "-")] = value }
    Clients::ReceiveReply.new(mail.to_s, recipients: mail.to).call
  end

  test "the words typed above the quote become a message, once" do
    with_inbound_mail do
      reply = <<~TEXT
        Oui, au pied du talus.
        Merci !

        Le jeu. 24 déc. 2026 à 10:12, Semisto Terranova
        <no-reply@example.org> a écrit :
        > Pour répondre, écris au-dessus de cette ligne
        > Où l'eau stagne-t-elle ?
      TEXT
      messages = receive { _1.body = reply }
      assert_equal [ "Oui, au pied du talus.\nMerci !" ], messages.map(&:body)
      assert messages.first.from_client?
      assert_empty receive { _1.body = reply }
      assert_equal 1, @channel.messages.count
      assert @guest.reload.last_read_at
    end
  end

  test "photos join the message, a signature's logo does not" do
    with_inbound_mail do
      messages = receive do |mail|
        mail.text_part = Mail::Part.new { body "Voilà la mare\n\nEnvoyé de mon iPhone" }
        mail.add_file(filename: "mare.jpg", content: file_fixture("terrain_gps.jpg").binread.then { _1 + ("\0" * 20.kilobytes) })
        mail.add_file(filename: "logo.png", content: file_fixture("plant.png").binread.first(500))
        mail.add_file(filename: "analyse.pdf", content: file_fixture("analyse_sol.pdf").binread)
      end
      assert_equal 2, messages.size
      assert_equal "Voilà la mare", messages.first.body
      assert messages.first.map_photo
      assert messages.second.map_document
    end
  end

  test "automatic answers and unknown addresses are left alone, a closed conversation says so" do
    with_inbound_mail do
      assert_empty receive(Auto_Submitted: "auto-replied") { _1.body = "Je suis en congé" }
      assert_empty receive(to: "reply+nobody@reponse.example.org") { _1.body = "Bonjour" }
      assert_equal 0, @channel.messages.count
      @guest.revoke!
      assert_enqueued_emails(1) { receive { _1.body = "Bonjour" } }
      assert_equal 0, @channel.messages.count
    end
  end

  test "quotes of the usual mail programs are cut" do
    {
      "Oui\n\nOp do 24 dec 2026 om 10:12 schreef Semisto <a@b.c>:\n> Hallo" => "Oui",
      "Oui\n\nDe : Semisto <a@b.c>\nEnvoyé : jeudi 24 décembre 2026\nObjet : x" => "Oui",
      "Oui\n________________________________\nFrom: x" => "Oui",
      "Oui\n-- \nClaire" => "Oui",
      "Le verger est au nord.\nOn y va ?" => "Le verger est au nord.\nOn y va ?",
      "Le voisin a dit : non" => "Le voisin a dit : non"
    }.each { |text, words| assert_equal words, Clients::ReplyText.extract(text) }
  end

  test "an HTML answer is read as text" do
    with_inbound_mail do
      messages = receive do |mail|
        mail.content_type = "text/html; charset=UTF-8"
        mail.body = "<div>Oui &amp; non</div><div>Demain</div><blockquote>Ancien</blockquote>"
      end
      assert_equal "Oui & non\nDemain", messages.first.body
    end
  end

  test "e-mails take answers only when the address is set up" do
    message = @channel.messages.create!(author: @map.owner, body: "Bonjour")
    assert_nil ClientMailer.messages(@guest, [ message.id ]).reply_to
    with_inbound_mail do
      mail = ClientMailer.messages(@guest, [ message.id ])
      assert_equal [ "reply+#{@guest.reply_key}@reponse.example.org" ], mail.reply_to
      assert_match "au-dessus de cette ligne", mail.text_part.body.decoded
    end
    @guest.update!(locale: "nl")
    assert_match "schrijft je", ClientMailer.messages(@guest, [ message.id ]).subject
  end
end

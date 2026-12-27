# E-mails to a project's clients (ClientGuest), who have no account: what the
# team wrote in the client channel, in the language they were invited in.
# Each carries their private link, so none is ever copied to the team of
# Semisto (MailBccInterceptor).
class ClientMailer < ApplicationMailer
  helper CommentsHelper

  def messages(guest, message_ids)
    @messages = guest.client_channel.messages.visible.where(id: message_ids).chronological.includes(:author, :client_guest, :map_photo, :map_document, parent: %i[author client_guest map_photo map_document]).to_a
    return if @messages.empty? || !guest.active?
    I18n.with_locale(guest.locale) do
      prepare(guest)
      @can_reply = Clients::ReplyAddress.configured? && guest.client_channel.chat_open?
      headers["Reply-To"] = Clients::ReplyAddress.for(guest) if @can_reply
      mail to: guest.email, subject: t("client_mailer.messages.subject", author: @messages.last.author_name, map: @map.name)
    end
  end

  # Their answer by e-mail came after the conversation closed.
  def not_delivered(guest)
    I18n.with_locale(guest.locale) do
      prepare(guest)
      @readable = guest.active?
      headers["Auto-Submitted"] = "auto-replied"
      mail to: guest.email, subject: t("client_mailer.not_delivered.subject", map: @map.name)
    end
  end

  private
    def prepare(guest)
      @guest = guest
      @map = guest.client_channel.map
      @host = guest.client_channel.host_for(guest).display_name
      @url = client_conversation_url(guest.token)
      headers[MailBccInterceptor::NO_COPY_HEADER] = "1"
    end

    # Always the guest's own language, even when their address has an account.
    def recipient_locale = nil
end

# Files an e-mail answer of a project's client (Clients::ReceiveReply), read
# from the bucket Amazon SES left it in.
class ClientReplyJob < ApplicationJob
  queue_as :default
  retry_on Providers::InboundMail::Unavailable, wait: :polynomially_longer, attempts: 8

  def perform(key, recipients)
    inbox = Providers::InboundMail.new
    source = inbox.read(key) or return
    Clients::ReceiveReply.new(source, recipients:).call
    inbox.delete(key)
  end
end

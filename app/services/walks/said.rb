module Walks
  # What a client wrote on their walk from this very browser, and what the
  # team answered to it: their flags are there when they come back, and nothing
  # more of the conversation.
  #
  # A link travels: lent to a neighbour, it must not open these words. So a
  # signed cookie, sent to this walk's address alone and unreadable to the
  # page, names the messages written here. It counts for this link and this
  # guest only: forged, copied from another walk, or once the link is taken
  # back, it opens nothing.
  class Said
    COOKIE = :walk_said
    KEPT = 180.days
    MOST = 40

    # How the client's page calls someone of the team: never a surname, nor an address.
    def self.called(user) = user.name.to_s.split.first.presence || I18n.t("relief_walk.page.team")

    def initialize(guest, cookies)
      @guest = guest
      @cookies = cookies
    end

    def remember!(message)
      @cookies.signed[COOKIE] = {
        value: { "walk" => key, "guest" => guest.id, "said" => (ids + [ message.id ]).last(MOST) },
        path: Rails.application.routes.url_helpers.client_walk_path(guest.walk_token),
        expires: KEPT, httponly: true, same_site: :lax, secure: Rails.env.production?
      }
    end

    # [{ id, body, at, on, replies: [{ id, by, body, on, more }] }], as they were written.
    def as_json(*)
      return [] if ids.empty?
      # Theirs, whatever the cookie names.
      mine = channel.messages.visible.where(client_guest_id: guest.id, id: ids).chronological.to_a
      replies = channel.messages.visible.where(parent_id: mine.map(&:id)).where.not(author_id: nil).chronological.includes(:author).group_by(&:parent_id)
      mine.map do |message|
        { id: message.id, body: message.body, at: message.lnglat, on: message.created_at.iso8601, replies: (replies[message.id] || []).map { reply(_1) } }
      end
    end

    private
      attr_reader :guest

      def channel = guest.client_channel
      def key = Digest::SHA256.hexdigest("walk said #{guest.walk_token}")

      def ids
        @ids ||= begin
          kept = @cookies.signed[COOKIE]
          valid = kept.is_a?(Hash) && kept["guest"] == guest.id && ActiveSupport::SecurityUtils.secure_compare(kept["walk"].to_s, key)
          valid ? Array(kept["said"]).grep(Integer).last(MOST) : []
        end
      end

      # A photo, a file or a voice stays in the conversation: said, not shown.
      def reply(message)
        { id: message.id, by: self.class.called(message.author), body: in_first_names(message.body), on: message.created_at.iso8601,
          more: message.spoken? || message.map_photo_id.present? || message.map_document_id.present? }
      end

      # « @Prénom Nom » is how the team calls one another.
      def in_first_names(body)
        return body unless body.include?("@")
        @team ||= channel.chat_participants.to_a.then { |people| people.map { |user| [ Collab::Mentions.handles(people)[user.id], self.class.called(user) ] } }.sort_by { |handle, _| -handle.length }
        @team.reduce(body) { |words, (handle, name)| words.gsub(/@#{Regexp.escape(handle)}/i, name) }
      end
  end
end

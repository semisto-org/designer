module Clients
  # What a guest sees on their page (ClientConversationsController): the
  # messages, who reads them, and their place drawn by its outline alone.
  # The design is not on it: the team shows it when it is ready, with the
  # deliverable, whose link is here once published.
  #
  # An answer shows in its place in time, with what it answers above it
  # (`replyTo`): nothing to open, unlike the team's threads.
  class Conversation
    REPLY_EXCERPT = 90

    def initialize(guest)
      @guest = guest
      @channel = guest.client_channel
      @map = @channel.map
    end

    def as_json(*)
      outline = MapSketch.new([ @map ]).outlines[@map.id]
      {
        path: @guest.path, name: @map.name, boundary: outline&.dig(:boundary), areaM2: @map.area_m2,
        me: @guest.name, emails: @guest.emails,
        host: @channel.host_for(@guest).display_name, team: @map.organization&.name,
        others: @channel.guests.active.where.not(id: @guest.id).order(:id).pluck(:name),
        replyByEmail: ReplyAddress.configured?,
        maxFileBytes: Post::MAX_FILE_BYTES,
        deliverablePath: (@map.deliverable.page_path if @map.deliverable&.live?)
      }.merge(messages)
    end

    # What the page asks again while it is open.
    def messages
      {
        open: @channel.chat_open?,
        lastReadAt: @guest.last_read_at&.iso8601,
        messages: @channel.messages.visible.chronological.includes(:author, :client_guest, :map_photo, parent: %i[author client_guest map_photo map_document], map_document: { file_attachment: :blob }).map { message(_1) }
      }
    end

    def message(message)
      {
        id: message.id, body: message.body, author: message.author_name,
        side: message.client_guest_id == @guest.id ? "me" : (message.from_client? ? "guest" : "team"),
        at: message.created_at.iso8601, edited: message.edited_at.present?,
        replyTo: message.parent && reply_to(message.parent), voice: message.voice_json(routes.client_conversation_voice_path(@guest.token, message)),
        location: message.lnglat, applause: message.applauded_by_ids.size,
        photo: message.map_photo && { id: message.map_photo.id, video: message.map_photo.video?, thumbUrl: photo_url(message.map_photo, "thumb"), url: photo_url(message.map_photo, message.map_photo.video? ? "video" : "large") },
        document: message.map_document && document(message.map_document)
      }
    end

    private
      def reply_to(first)
        return { id: nil, author: nil, excerpt: I18n.t("collab.chat.thread.deleted") } if first.deleted?
        { id: first.id, author: (first.author_name unless first.client_guest_id == @guest.id), excerpt: first.excerpt(REPLY_EXCERPT) }
      end

      def document(document)
        blob = document.file.attached? ? document.file.blob : nil
        { id: document.id, name: blob&.filename&.to_s || document.title, kind: document.kind, byteSize: blob&.byte_size, url: routes.client_conversation_document_path(@guest.token, document) }
      end

      def photo_url(photo, size) = routes.client_conversation_photo_path(@guest.token, photo, size:)
      def routes = Rails.application.routes.url_helpers
  end
end

module Api
  module Hub
    # One map's team discussion, to read. Loading it does not mark it read: `read`
    # does, once it was in front of someone.
    class MessagesController < BaseController
      LINK_LIFETIME = 1.hour
      PAGE = 60

      before_action :set_map

      # The latest messages outside the threads, oldest first, each followed by
      # its answers; `before` (an id) goes further back.
      def index
        shown = discussion.where(parent_id: nil)
        shown = shown.where(id: ...Integer(params[:before], 10)) if params[:before].to_s.match?(/\A\d{1,18}\z/)
        page = shown.order(id: :desc).limit(PAGE + 1).pluck(:id)
        roots = page.first(PAGE)
        messages = discussion.where(id: roots).or(discussion.where(parent_id: roots)).chronological
          .includes(:author, :agent, :field_check, { map_photo: { image_attachment: :blob } }, { map_document: { file_attachment: :blob } }, applauses: :user)
        render json: {
          member: { id: @member.id, name: @member.display_name },
          map: { id: @map.id, name: @map.name, open: @map.chat_open?, url: "#{request.base_url}/messages/maps/#{@map.id}" },
          lastReadAt: CommentRead.find_by(user: @member, commentable: @map)&.last_read_at&.iso8601,
          older: page.size > PAGE,
          messages: messages.map { message_json(_1) }
        }
      end

      def read
        CommentRead.mark!(@member, @map)
        head :no_content
      end

      # Files are handed out one at a time, as short-lived links.
      def voice
        message = discussion.find(params[:id])
        return refuse("not_found", :not_found) if message.deleted? || !message.voice.attached?
        link_to_file message.voice
      end

      def photo
        photo = discussion.find(params[:id]).then { _1.map_photo unless _1.deleted? }
        return refuse("not_found", :not_found) unless photo&.image&.attached?
        link_to_file photo.still(:large).processed
      end

      def document
        document = discussion.find(params[:id]).then { _1.map_document unless _1.deleted? }
        return refuse("not_found", :not_found) unless document&.file&.attached?
        link_to_file document.file, disposition: :attachment
      end

      private
        def set_map = @map = maps.find(params[:map_id])
        def discussion = @map.comments.shown
        def serializer = @serializer ||= Collab::CommentSerializer.new(@map, @member)

        # As the map shows it, without the addresses that need a session here.
        def message_json(message)
          json = serializer.call(message).except(:agentRun, :canEdit, :canDelete)
          json[:voice] = json[:voice].except(:url) if json[:voice]
          json[:document] = json[:document].except(:previewUrl, :downloadUrl) if json[:document]
          json
        end

        def link_to_file(file, disposition: :inline)
          render json: { url: stored_file_url(file, expires_in: LINK_LIFETIME, disposition:), expiresIn: LINK_LIFETIME.to_i }
        end
    end
  end
end

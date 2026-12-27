module Api
  module Hub
    # One map's team discussion. Loading it does not mark it read: `read` does,
    # once it was in front of someone. Writing follows the rules of the map's own
    # page (Maps::CommentsController), and tells everyone the same way.
    class MessagesController < BaseController
      LINK_LIFETIME = 1.hour
      PAGE = 60
      # Its files come through the other app: larger ones are joined here.
      FILE_MAX = 50.megabytes
      # A message sent again within this time, its answer lost on the way, is not written twice.
      SENT_KEPT = 1.day
      KEY = /\A[\w-]{8,64}\z/

      before_action :set_map
      before_action :require_open_chat, only: %i[create update]
      before_action :set_own_message, only: :update
      rate_limit to: 60, within: 1.minute, by: -> { @member.id }, only: %i[create update destroy], with: -> { refuse("too_many", :too_many_requests) }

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
          map: { id: @map.id, name: @map.name, open: @map.chat_open?, files: joins_files?, url: "#{request.base_url}/messages/maps/#{@map.id}" },
          level: CommentSubscription.chat_level(@member, @map),
          lastReadAt: CommentRead.find_by(user: @member, commentable: @map)&.last_read_at&.iso8601,
          older: page.size > PAGE,
          people: serializer.mentionable(@map).map { _1.slice(:name, :handle, :agent) },
          messages: messages.map { message_json(_1) }
        }
      end

      # `key`: chosen by the sender for this message, the same when it is sent again.
      def create
        parent = discussion.find_by(id: params[:parent_id]) if params[:parent_id].present?
        return refuse("thread_gone", :unprocessable_entity) if params[:parent_id].present? && !parent
        once do
          message = @map.comments.new(commentable: @map, author: @member, body: params[:body], parent:)
          next unless join_file(message) && join_voice(message)
          message.save ? show(message, :created) : refuse_invalid(message)
          message if message.persisted?
        end
      end

      def update
        return refuse_invalid(@message) unless @message.update(body: params[:body])
        show(@message)
      end

      def destroy
        message = discussion.visible.find(params[:id])
        return refuse("not_yours", :forbidden) unless message.author_id == @member.id || @map.manageable_by?(@member)
        message.soft_delete!
        head :no_content
      end

      def read
        CommentRead.mark!(@member, @map)
        head :no_content
      end

      # How much of it reaches them, the same choice in both apps (CHAT_LEVELS).
      def level
        level = params[:level].to_s
        return refuse("invalid", :unprocessable_entity) unless CommentSubscription::CHAT_LEVELS.include?(level)
        CommentSubscription.set_chat_level(@member, @map, level)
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
        def require_open_chat = (refuse("closed", :forbidden) unless @map.chat_open?)
        # What the map's page asks of who adds a photo or a document (MapScoped#require_editor!).
        def joins_files? = @map.editable_by?(@member) && !@map.archived? && !@map.read_only_by_plan?

        def set_own_message
          @message = discussion.visible.find(params[:id])
          refuse("not_yours", :forbidden) unless @message.written_by?(@member)
        end

        # The block writes the message, and gives it back once saved.
        def once
          return yield unless params[:key].to_s.match?(KEY)
          kept = "hub/sent/#{@member.id}/#{@map.id}/#{params[:key]}"
          unless Rails.cache.write(kept, 0, unless_exist: true, expires_in: SENT_KEPT)
            sent = @map.comments.find_by(id: Rails.cache.read(kept))
            return sent ? show(sent) : refuse("being_sent", :conflict)
          end
          written = nil
          begin
            written = yield
          ensure
            written ? Rails.cache.write(kept, written.id, expires_in: SENT_KEPT) : Rails.cache.delete(kept)
          end
        end

        # A picture or a video joins the map's photos, anything else its documents,
        # out of the library, as from the map's own page.
        def join_file(message)
          upload = params[:file].presence or return true
          return refuse("invalid", :unprocessable_entity) && false unless upload.respond_to?(:tempfile)
          return refuse("cannot_join", :forbidden) && false unless joins_files?
          return refuse("too_large", :unprocessable_entity) && false if upload.size > FILE_MAX
          joined = photo?(upload) ? photo_from(upload) : @map.all_documents.new(file: upload, uploaded_by: @member, origin: "chat", in_library: false)
          return refuse_invalid(joined) && false unless joined.persisted? || joined.save
          joined.is_a?(MapPhoto) ? message.map_photo = joined : message.map_document = joined
        end

        def photo?(upload) = MapPhoto::UPLOAD_TYPES.include?(Marcel::MimeType.for(upload.tempfile, name: upload.original_filename))

        # A photo the map already has is shown again, not refused.
        def photo_from(upload)
          photo = @map.photos.new(image: upload, uploaded_by: @member, source: "web")
          return photo if photo.valid? || !photo.errors.of_kind?(:base, :already_imported)
          @map.photos.find_by(checksum: photo.checksum) || photo
        end

        def join_voice(message)
          upload = params[:voice].presence or return true
          recording = Collab::VoiceRecording.read(upload.tempfile.path) if upload.respond_to?(:tempfile)
          return refuse("invalid", :unprocessable_entity, message: I18n.t("collab.chat.errors.voice")) && false unless recording
          message.voice_recording = recording
        end

        def refuse_invalid(record) = refuse("invalid", :unprocessable_entity, message: record.errors.full_messages.to_sentence)

        def link_to_file(file, disposition: :inline)
          render json: { url: stored_file_url(file, expires_in: LINK_LIFETIME, disposition:), expiresIn: LINK_LIFETIME.to_i }
        end
    end
  end
end

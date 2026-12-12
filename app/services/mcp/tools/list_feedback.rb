module Mcp
  module Tools
    # What people told Semisto with « Un retour ? »: the person's own
    # feedback, or everyone's for Semisto's team (admins), newest first.
    # With feedback_id, one feedback with its annotated screenshot and the
    # pictures it joined as images to look at; every joined file comes with
    # a link to download it. Read only: answering happens by e-mail.
    class ListFeedback < Base
      MAX_SIDE = 1568
      LIMIT = 50
      # Joined pictures sent as images with one feedback, besides the screenshot.
      MAX_IMAGES = 4

      arguments(
        properties: {
          feedback_id: { type: "integer", minimum: 1, description: :feedback_id },
          status: { type: "string", enum: Feedback::STATUSES + %w[awaiting], description: :feedback_status },
          since: { type: "string", format: "date", description: :feedback_since },
          limit: { type: "integer", minimum: 1, maximum: LIMIT, description: :feedback_limit }
        }
      )
      hints

      def perform(feedback_id: nil, status: nil, since: nil, limit: 20)
        return one(feedback_id) if feedback_id

        scope = visible.newest_first.includes(:user, :map, screenshot_attachment: :blob, files_attachments: :blob)
        scope = scope.where(created_at: Date.iso8601(since).beginning_of_day..) if since
        scope = status == "awaiting" ? scope.awaiting : scope.where(status:) if status
        { scope: user.admin? ? "everyone" : "mine", feedback: scope.limit(limit).map { |feedback| feedback_json(feedback) } }
      rescue Date::Error
        raise ToolError, t("errors.invalid_date", value: since)
      end

      private
        def visible = user.admin? ? Feedback.all : user.feedbacks

        def one(id)
          feedback = visible.find_by(id:) or raise ToolError, t("errors.feedback_not_found", id:)
          @images = [ screenshot_of(feedback), *pictures_of(feedback) ].compact
          feedback_json(feedback)
        end

        def feedback_json(feedback)
          {
            id: feedback.id, message: feedback.message, created_at: feedback.created_at.iso8601,
            author: user.admin? ? { name: feedback.user.display_name, email: feedback.user.email_address } : nil,
            page_url: feedback.path && "#{origin}#{feedback.path}",
            map: feedback.map && { id: feedback.map.id, name: feedback.map.name },
            wants_call: feedback.wants_call,
            status: feedback.status, reply: feedback.reply, status_changed_at: feedback.status_changed_at&.iso8601,
            online: feedback.shipped_at && {
              at: feedback.shipped_at.iso8601, what_changed: feedback.what_changed,
              try_url: "#{origin}#{feedback.try_path}", commit: user.admin? ? feedback.shipped_commit : nil
            }.compact,
            screenshot: feedback.screenshot.attached?,
            files: feedback.files.map { |file| { name: file.filename.to_s, content_type: file.content_type, byte_size: file.byte_size, url: "#{origin}#{Rails.application.routes.url_helpers.rails_blob_path(file, only_path: true)}" } }.presence,
            context: feedback.context.presence,
            app_version: feedback.app_version
          }.compact
        end

        def screenshot_of(feedback)
          picture(feedback.screenshot, feedback) if feedback.screenshot.attached?
        end

        def pictures_of(feedback)
          feedback.files.select { |file| Feedback::PREVIEW_TYPES.include?(file.content_type) }.first(MAX_IMAGES).map { |file| picture(file, feedback) }
        end

        def picture(attachment, feedback)
          attachment.variant(resize_to_limit: [ MAX_SIDE, MAX_SIDE ], format: :jpeg, saver: { quality: 85 }).processed.download
        rescue StandardError => e
          Rails.logger.warn("[mcp] feedback #{feedback.id} picture unreadable: #{e.class}: #{e.message}")
          nil
        end

        def content_for(data)
          return super if @images.blank?
          super + @images.map { |image| { type: "image", data: Base64.strict_encode64(image), mimeType: "image/jpeg" } }
        end

        def summarize_result(data) = data[:feedback] ? { feedback: data[:feedback].size } : { feedback_id: data[:id] }
    end
  end
end

module Mcp
  module Tools
    # The map's live discussion (« Discussion de la carte »), for its members:
    # what the team said while working, in the office or on the land, with
    # the elements each message cites, the spot it is pinned to and its
    # photo or document (read with get_document). Read only: the AI summarizes, finds what was decided, links a
    # remark to the map; it does not speak in the discussion.
    # With channel_id instead: a channel of the person's team (« Messages »,
    # TeamChannel), found with list_channels. With `with_client`: the
    # project's conversation with its client (ClientChannel).
    class ListDiscussion < Base
      MAX = 200

      arguments(
        properties: {
          map_id: { type: "integer", minimum: 1, description: :discussion_map_id },
          channel_id: { type: "integer", minimum: 1, description: :discussion_channel_id },
          with_client: { type: "boolean", description: :discussion_with_client },
          limit: { type: "integer", minimum: 1, maximum: MAX, default: 50, description: :limit },
          before_id: { type: "integer", minimum: 1, description: :discussion_before_id },
          since: { type: "string", format: "date", description: :discussion_since }
        }
      )
      hints

      def perform(map_id: nil, channel_id: nil, with_client: false, limit: 50, before_id: nil, since: nil)
        raise ToolError, t("errors.discussion_target") unless map_id.nil? ^ channel_id.nil?
        return channel_messages(channel_id, limit.clamp(1, MAX), before_id, since) if channel_id
        map = find_map!(map_id)
        return client_messages(map, limit.clamp(1, MAX), before_id, since) if with_client
        raise ToolError, t("errors.discussion_closed") unless map.chat_member?(user)

        scope = map.comments.visible.includes(:author, :agent, :map_photo, :map_document, :field_check)
        scope = scope.where(comments: { id: ...before_id }) if before_id
        scope = scope.where(created_at: Date.iso8601(since).beginning_of_day..) if since
        page = scope.order(created_at: :desc, id: :desc).limit(limit.clamp(1, MAX)).to_a
        older = page.size == limit && scope.where(comments: { id: ...page.last.id }).exists?
        features = map.features.where(id: page.flat_map(&:feature_ids).uniq).index_by(&:id)
        read = CommentRead.find_by(user:, commentable: map)&.last_read_at

        {
          messages: page.reverse.map { |comment| message_json(comment, features, read) },
          # False when the map's plan has no discussion any more: read only.
          open: map.chat_open?,
          members: map.chat_participants.order(:id).map(&:display_name),
          # The team's AI colleague, when a team admin switched her on for this
          # map: team members mention her in the app, she answers here.
          ai_colleague: map.colleague&.name,
          # Who gets the e-mail digest without asking (on a team map, its
          # project team), and whether this user gets it.
          digest_to: map.chat_audience.order(:id).map(&:display_name),
          digest_for_you: CommentSubscription.chat_subscribed?(user, map),
          # How much of it reaches this user, and where (the bell, e-mail, the phone).
          notifications: { level: CommentSubscription.chat_level(user, map), bell: user.chat_notify_app, email: user.comment_emails, phone: user.chat_notify_push },
          next_before_id: (page.last.id if older),
          url: "#{map_url(map)}?discussion=#{map.comment_key}"
        }
      rescue Date::Error
        raise ToolError, t("errors.discussion_date", value: since)
      end

      private
        def channel_messages(channel_id, limit, before_id, since)
          channel = TeamChannel.readable_by(user).find_by(id: channel_id)
          raise ToolError, t("errors.channel_not_found") unless channel

          scope = channel.messages.visible.includes(:author)
          scope = scope.where(team_messages: { id: ...before_id }) if before_id
          scope = scope.where(created_at: Date.iso8601(since).beginning_of_day..) if since
          page = scope.order(created_at: :desc, id: :desc).limit(limit).to_a
          older = page.size == limit && scope.where(team_messages: { id: ...page.last.id }).exists?
          read = CommentRead.find_by(user:, commentable: channel)&.last_read_at
          {
            channel: { id: channel.id, name: channel.name, team: channel.organization.name, private: channel.restricted? },
            messages: page.reverse.map do |message|
              {
                id: message.id, in_reply_to: message.parent_id, author: message.author_name, mine: message.written_by?(user), body: message.body,
                voice_seconds: message.voice_seconds,
                created_at: message.created_at.iso8601, edited: message.edited_at.present?,
                unread: !message.written_by?(user) && (read.nil? || message.created_at > read)
              }.compact
            end,
            open: channel.chat_open?,
            members: channel.chat_participants.order(:id).map(&:display_name),
            notifications: { level: CommentSubscription.chat_level(user, channel), bell: user.chat_notify_app, email: user.comment_emails, phone: user.chat_notify_push },
            next_before_id: (page.last.id if older),
            url: "#{origin}#{channel.path}"
          }
        end

        # Never made just to be read: an AI looking does not open a channel.
        def client_messages(map, limit, before_id, since)
          raise ToolError, t("errors.client_channel_closed") unless ClientChannel.shown_to?(user, map)
          channel = ClientChannel.find_by(map_id: map.id) || ClientChannel.new(map:)
          scope = channel.persisted? ? channel.messages.visible.includes(:author, :client_guest, :map_document) : ClientMessage.none
          scope = scope.where(client_messages: { id: ...before_id }) if before_id
          scope = scope.where(created_at: Date.iso8601(since).beginning_of_day..) if since
          page = scope.order(created_at: :desc, id: :desc).limit(limit).to_a
          older = page.size == limit && scope.where(client_messages: { id: ...page.last.id }).exists?
          read = CommentRead.find_by(user:, commentable: channel)&.last_read_at if channel.persisted?
          {
            with_client: true,
            clients: channel.guests.active.order(:id).map { |guest| { name: guest.name, last_seen_at: guest.last_read_at&.iso8601 } },
            messages: page.reverse.map do |message|
              {
                id: message.id, in_reply_to: message.parent_id, author: message.author_name, by_client: message.from_client?, mine: message.written_by?(user), body: message.body,
                voice_seconds: message.voice_seconds,
                created_at: message.created_at.iso8601, edited: message.edited_at.present?,
                unread: !message.written_by?(user) && (read.nil? || message.created_at > read),
                location: message.lnglat, photo_id: message.map_photo_id,
                document: message.map_document && { id: message.map_document_id, title: message.map_document.title, in_library: message.map_document.in_library? }
              }.compact
            end,
            open: channel.chat_open?,
            members: channel.chat_participants.order(:id).map(&:display_name),
            next_before_id: (page.last.id if older),
            url: "#{origin}#{channel.path}"
          }
        end

        def message_json(comment, features, read)
          {
            id: comment.id,
            # Answers this message, in a thread.
            in_reply_to: comment.parent_id,
            author: comment.author_name,
            # Written by the team's AI colleague, at the request of a member.
            by_ai_colleague: comment.by_agent? || nil,
            requested_by: (comment.author.display_name if comment.by_agent?),
            mine: comment.written_by?(user),
            body: comment.body,
            # Spoken, without words: only the website and the app play it.
            voice_seconds: comment.voice_seconds,
            created_at: comment.created_at.iso8601,
            edited: comment.edited?,
            unread: read.nil? || (comment.created_at > read && !comment.written_by?(user)),
            features: comment.feature_ids.filter_map { |id| features[id] }.map do |f|
              { id: f.id, name: Collab::CommentSerializer.feature_label(f), layer: f.layer, kind: f.kind }
            end,
            # « À voir sur place »: the task it became.
            field_check: comment.field_check && { task_id: comment.field_check.id, done: comment.field_check.done? },
            location: comment.lnglat,
            photo_id: comment.map_photo_id,
            document: comment.map_document && { id: comment.map_document_id, title: comment.map_document.title, in_library: comment.map_document.in_library? }
          }.compact
        end

        def summarize_result(data) = { messages: data[:messages].size }
    end
  end
end

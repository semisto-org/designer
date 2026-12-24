module Mcp
  module Tools
    # I02 (Eric, December 2026): the AI tells the map's team about a risk it
    # saw (a tree that will reach a line, a pond that will overflow towards
    # the neighbour…), in the map's live discussion, signed by the person it
    # works for: where (features cited, a pinned point), why and what to do.
    # Members are told as for any message (bell, e-mail, phone). The design
    # itself is not touched.
    class FlagRisk < Base
      requirement :write
      arguments(
        properties: {
          map_id: { type: "integer", minimum: 1, description: :map_id },
          kind: { type: "string", enum: Risks::Assessment::KINDS, description: :risk_kind },
          title: { type: "string", minLength: 3, maxLength: 140, description: :risk_title },
          why: { type: "string", minLength: 3, maxLength: 1500, description: :risk_why },
          todo: { type: "string", maxLength: 1500, description: :risk_todo },
          feature_ids: { type: "array", maxItems: Comment::MAX_FEATURES, uniqueItems: true, items: { type: "integer", minimum: 1 }, description: :risk_feature_ids },
          point: { type: "array", minItems: 2, maxItems: 2, items: { type: "number" }, description: :risk_point }
        },
        required: %w[map_id kind title why]
      )
      hints(read_only: false, destructive: false, idempotent: false)

      def perform(map_id:, kind:, title:, why:, todo: nil, feature_ids: [], point: nil)
        map = find_map!(map_id)
        raise ToolError, t("errors.discussion_closed") unless map.chat_member?(user)
        raise ToolError, t("errors.discussion_plan") unless map.chat_open?
        require_write!(map, role: false)

        body = [
          t("tools.flag_risk.message.title", kind: I18n.t("risks.kinds.#{kind}"), title: title.squish),
          t("tools.flag_risk.message.why", text: why.strip),
          (t("tools.flag_risk.message.todo", text: todo.strip) if todo.present?)
        ].compact.join("\n")
        ids = map.features.where(id: feature_ids).pluck(:id)
        comment = map.comments.create!(commentable: map, author: user, body: body.truncate(Comment::MAX_LENGTH),
                                       feature_ids: ids, location: point)
        { message_id: comment.id, feature_ids: ids, discussion_url: "#{map_url(map)}?discussion=#{map.comment_key}" }
      rescue ActiveRecord::RecordInvalid => error
        raise ToolError, error.record.errors.full_messages.to_sentence
      end

      private
        def summarize_result(data) = { message_id: data[:message_id] }
    end
  end
end

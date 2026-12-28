module Collab
  # What stands in place of a deleted message that was answered in a thread:
  # whose it was and when, never its words, its photo or its spot.
  class MessagePlaceholder
    def initialize(message)
      @message = message
    end

    def as_json(*)
      {
        id: @message.id, parentId: nil, deleted: true, body: I18n.t("collab.chat.thread.deleted"),
        author: { id: @message.human_author_id || 0, name: @message.author_name, avatarUrl: nil },
        createdAt: @message.created_at.iso8601, editedAt: nil, mentions: [],
        applause: { count: 0, mine: false, names: [] }, features: [], canEdit: false, canDelete: false
      }
    end
  end
end

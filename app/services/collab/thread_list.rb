module Collab
  # The map's discussions at a glance: one row per thread that has comments
  # (plus the map's own thread, the live discussion, for its members only),
  # newest activity first.
  class ThreadList
    PREVIEW = 120

    def initialize(map, user)
      @map = map
      @user = user
    end

    def call
      comments = @map.discussion_comments.visible
      comments = comments.where.not(commentable_type: "Map") unless chat_member?
      counts = comments.group(:commentable_type, :commentable_id).count
      latest = comments.select("DISTINCT ON (comments.commentable_type, comments.commentable_id) comments.*")
        .order(:commentable_type, :commentable_id, created_at: :desc, id: :desc).includes(:author, :agent)
        .index_by { |c| [ c.commentable_type, c.commentable_id ] }
      from_others = comments.not_written_by(@user).group(:commentable_type, :commentable_id).maximum(:created_at)
      reads = CommentRead.where(user: @user).index_by { |r| [ r.commentable_type, r.commentable_id ] }
      subscribed = CommentSubscription.where(user: @user).pluck(:commentable_type, :commentable_id).to_set

      keys = counts.keys
      keys |= [ [ "Map", @map.id ] ] if chat_member?
      commentables = load_commentables(keys)
      rows = keys.filter_map do |key|
        record = commentables[key] or next
        last = latest[key]
        seen = reads[key]&.last_read_at
        newest_foreign = from_others[key]
        {
          type: key[0], id: key[1], key: record.comment_key, title: record.comment_title, url: record.comment_path,
          layer: (record.layer if record.respond_to?(:layer)), kind: (record.kind if record.respond_to?(:kind)),
          count: counts[key] || 0,
          lastCommentAt: last&.created_at&.iso8601,
          lastAuthorName: last&.author_name,
          preview: last && MessageFormat.excerpt(last.body, PREVIEW),
          unread: newest_foreign.present? && (seen.nil? || newest_foreign > seen),
          subscribed: key[0] == "Map" ? CommentSubscription.chat_subscribed?(@user, @map) : subscribed.include?(key)
        }
      end
      active, quiet = rows.partition { |row| row[:lastCommentAt] }
      active.sort_by { |row| row[:lastCommentAt] }.reverse + quiet
    end

    private
      def chat_member? = @chat_member ||= @map.chat_member?(@user)

      def load_commentables(keys)
        keys.group_by(&:first).flat_map do |type, pairs|
          next [] unless Commentable::TYPES.include?(type)
          scope = type.constantize.where(id: pairs.map(&:last))
          scope = scope.includes(:map_document) if type == "DocumentAnnotation"
          scope.select { |r| r.comment_map == @map }.map { |r| [ [ type, r.id ], r ] }
        end.to_h
      end
  end
end

module Collab
  # The bell in the header (« Notifications »): the maps whose discussion has
  # messages the person has not read, across all their maps, newest first
  # (Michael, 2026-11-04). Each map counts by the person's level on it
  # (CommentSubscription.chat_level): every message, only the ones naming
  # them, or nothing. Messages older than WINDOW are left out, so joining a
  # long-running map does not ring for its whole past.
  #
  # The team's channels (TeamChannel) are counted the same way, on their own
  # list (`channel_items`): the phone app of before them only knows maps. So
  # are the projects' client channels (ClientChannel, `client_items`).
  class ChatInbox
    WINDOW = 30.days
    EXCERPT = 140

    Item = Data.define(:map, :unread, :mentions, :last) do
      def as_json(*)
        {
          mapId: map.id, mapName: map.name, unread:, mentions:,
          lastAt: last.created_at.iso8601,
          last: { author: last.author_name, avatarUrl: (last.by_agent? ? last.agent.avatar_url : last.author.avatar_url), body: last.excerpt(EXCERPT) },
          url: "/maps/#{map.id}?discussion=#{map.comment_key}"
        }
      end
    end

    ChannelItem = Data.define(:channel, :unread, :mentions, :last) do
      def as_json(*)
        {
          channelId: channel.id, name: channel.name, teamName: channel.organization.name, unread:, mentions:,
          lastAt: last.created_at.iso8601,
          last: { author: last.author_name, avatarUrl: last.author.avatar_url, body: last.excerpt(EXCERPT) },
          url: channel.path
        }
      end
    end

    # What a project's client wrote (« Avec le client »).
    ClientItem = Data.define(:channel, :unread, :mentions, :last) do
      def as_json(*)
        {
          clientMapId: channel.map_id, mapName: channel.map.name, name: channel.name, unread:, mentions:,
          lastAt: last.created_at.iso8601,
          last: { author: last.author_name, avatarUrl: last.author_avatar_url, body: last.excerpt(EXCERPT) },
          url: channel.path
        }
      end
    end

    # `here`: without the maps whose discussion the person follows in My
    # Semisto (HubLink), as on this site's bell and « Messages ».
    def initialize(user, here: false, now: Time.current)
      @user = user
      @here = here
      @now = now
    end

    def items
      @items ||= build
    end

    def channel_items
      @channel_items ||= build_channels
    end

    def client_items
      @client_items ||= build_clients
    end

    # Messages counted on the bell (0 when the person turned it off).
    def total = @user.chat_notify_app ? (items + channel_items + client_items).sum(&:unread) : 0

    def as_json(*)
      { items: items.map(&:as_json), channels: channel_items.map(&:as_json), clients: client_items.map(&:as_json), total:, enabled: @user.chat_notify_app }
    end

    # « Tout marquer comme lu ».
    def mark_all_read!
      items.each { |item| CommentRead.mark!(@user, item.map, at: @now) }
      channel_items.each { |item| CommentRead.mark!(@user, item.channel, at: @now) }
      client_items.each { |item| CommentRead.mark!(@user, item.channel, at: @now) }
      @items = @channel_items = @client_items = []
    end

    # The person's discussions: maps where they take part in the chat.
    def maps
      direct = MapMembership.where(user: @user, role: %w[owner editor]).or(MapMembership.where(user: @user, chat_access: true)).select(:map_id)
      Map.active.where(id: direct).or(Map.active.where(organization_id: @user.organization_memberships.select(:organization_id)))
    end

    # The teams whose discussions they follow over there.
    def hub_team_ids = @hub_team_ids ||= @user.organization_memberships.in_hub.pluck(:organization_id)

    private
      def counted_maps = out_of_hub(maps)

      def out_of_hub(maps)
        return maps unless @here && hub_team_ids.any?
        maps.where(id: Map.where.not(organization_id: hub_team_ids).or(Map.where(organization_id: nil)).select(:id))
      end

      def build
        rows = unread_rows
        return [] if rows.empty?
        by_id = Map.where(id: rows.keys).index_by(&:id)
        lasts = Comment.visible.where(commentable_type: "Map", map_id: rows.keys).not_written_by(@user)
          .select("DISTINCT ON (map_id) comments.*").order(:map_id, created_at: :desc, id: :desc)
          .includes(:author, :agent).index_by(&:map_id)

        rows.filter_map do |map_id, (count, mentions)|
          map = by_id[map_id]
          next unless map && lasts[map_id]
          unread = counted(map, count, mentions)
          Item.new(map:, unread:, mentions:, last: lasts[map_id]) if unread.positive?
        end.sort_by { |item| -item.last.created_at.to_f }
      end

      def build_channels
        channels = TeamChannel.active.readable_by(@user)
        rows = unread_channel_rows(channels)
        return [] if rows.empty?
        lasts = TeamMessage.visible.where(team_channel_id: rows.keys).not_written_by(@user)
          .select("DISTINCT ON (team_channel_id) team_messages.*").order(:team_channel_id, created_at: :desc, id: :desc)
          .includes(:author).index_by(&:team_channel_id)

        channels.where(id: rows.keys).includes(:organization).filter_map do |channel|
          count, mentions = rows[channel.id]
          unread = counted(channel, count, mentions)
          ChannelItem.new(channel:, unread:, mentions:, last: lasts[channel.id]) if unread.positive?
        end.sort_by { |item| -item.last.created_at.to_f }
      end

      def build_clients
        channels = ClientChannel.where(map_id: out_of_hub(ClientChannel.maps_read_by(@user)).select(:id))
        rows = unread_client_rows(channels)
        return [] if rows.empty?
        lasts = ClientMessage.visible.where(client_channel_id: rows.keys).not_written_by(@user)
          .select("DISTINCT ON (client_channel_id) client_messages.*").order(:client_channel_id, created_at: :desc, id: :desc)
          .includes(:author, :client_guest).index_by(&:client_channel_id)

        channels.where(id: rows.keys).includes(:map).filter_map do |channel|
          count, mentions = rows[channel.id]
          unread = counted(channel, count, mentions)
          ClientItem.new(channel:, unread:, mentions:, last: lasts[channel.id]) if unread.positive?
        end.sort_by { |item| -item.last.created_at.to_f }
      end

      # What a room adds to the bell, by the person's level on it.
      def counted(room, count, mentions)
        case CommentSubscription.chat_level(@user, room)
        when "all" then count
        when "mentions" then mentions
        else 0
        end
      end

      def unread_channel_rows(channels)
        join = TeamMessage.sanitize_sql_array([ <<~SQL, @user.id ])
          LEFT JOIN comment_reads cr ON cr.user_id = ? AND cr.commentable_type = 'TeamChannel' AND cr.commentable_id = team_messages.team_channel_id
        SQL
        mention = TeamMessage.sanitize_sql_array([ "COUNT(*) FILTER (WHERE ? = ANY(team_messages.mentioned_user_ids))", @user.id ])
        TeamMessage.visible.where(team_channel_id: channels.select(:id)).not_written_by(@user)
          .where(created_at: (@now - WINDOW)..)
          .joins(join).where("cr.last_read_at IS NULL OR team_messages.created_at > cr.last_read_at")
          .group(:team_channel_id).pluck(:team_channel_id, Arel.sql("COUNT(*)"), Arel.sql(mention))
          .to_h { |id, count, mentions| [ id, [ count, mentions ] ] }
      end

      def unread_client_rows(channels)
        join = ClientMessage.sanitize_sql_array([ <<~SQL, @user.id ])
          LEFT JOIN comment_reads cr ON cr.user_id = ? AND cr.commentable_type = 'ClientChannel' AND cr.commentable_id = client_messages.client_channel_id
        SQL
        mention = ClientMessage.sanitize_sql_array([ "COUNT(*) FILTER (WHERE ? = ANY(client_messages.mentioned_user_ids))", @user.id ])
        ClientMessage.visible.where(client_channel_id: channels.select(:id)).not_written_by(@user)
          .where(created_at: (@now - WINDOW)..)
          .joins(join).where("cr.last_read_at IS NULL OR client_messages.created_at > cr.last_read_at")
          .group(:client_channel_id).pluck(:client_channel_id, Arel.sql("COUNT(*)"), Arel.sql(mention))
          .to_h { |id, count, mentions| [ id, [ count, mentions ] ] }
      end

      # { map_id => [unread, unread naming the person] }
      def unread_rows
        join = Comment.sanitize_sql_array([ <<~SQL, @user.id ])
          LEFT JOIN comment_reads cr ON cr.user_id = ? AND cr.commentable_type = 'Map' AND cr.commentable_id = comments.map_id
        SQL
        mention = Comment.sanitize_sql_array([ "COUNT(*) FILTER (WHERE ? = ANY(comments.mentioned_user_ids))", @user.id ])
        Comment.visible.where(commentable_type: "Map", map_id: counted_maps.select(:id)).not_written_by(@user)
          .where(created_at: (@now - WINDOW)..)
          .joins(join).where("cr.last_read_at IS NULL OR comments.created_at > cr.last_read_at")
          .group(:map_id).pluck(:map_id, Arel.sql("COUNT(*)"), Arel.sql(mention))
          .to_h { |map_id, count, mentions| [ map_id, [ count, mentions ] ] }
      end
  end
end

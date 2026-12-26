module Mcp
  module Tools
    # What waits for the person in the discussions of all their maps (the
    # bell in the header, Collab::ChatInbox), and where a message reaches
    # them (the bell, e-mail, the phone) and how much, map by map. Read only:
    # the settings change in « Mon compte » and in each discussion. Also the
    # person's « Un retour ? » that just went « En ligne », not opened yet.
    class GetNotifications < Base
      arguments(properties: {})
      hints

      def perform
        inbox = Collab::ChatInbox.new(user)
        {
          unread: inbox.items.map do |item|
            {
              map_id: item.map.id, map_name: item.map.name, unread: item.unread, mentions: item.mentions,
              last_message: { author: item.last.author_name, body: Collab::MessageFormat.excerpt(item.last.body, Collab::ChatInbox::EXCERPT), created_at: item.last.created_at.iso8601 },
              url: "#{map_url(item.map)}?discussion=#{item.map.comment_key}"
            }
          end,
          # The team's channels (« Messages »), read with list_discussion's channel_id.
          team_channels_unread: inbox.channel_items.map do |item|
            {
              channel_id: item.channel.id, name: item.channel.name, team: item.channel.organization.name, unread: item.unread, mentions: item.mentions,
              last_message: { author: item.last.author_name, body: Collab::MessageFormat.excerpt(item.last.body, Collab::ChatInbox::EXCERPT), created_at: item.last.created_at.iso8601 },
              url: "#{origin}#{item.channel.path}"
            }
          end,
          # What the projects' clients wrote (« Avec le client »), read with list_discussion's with_client.
          clients_unread: inbox.client_items.map do |item|
            {
              map_id: item.channel.map_id, map_name: item.channel.map.name, unread: item.unread, mentions: item.mentions,
              last_message: { author: item.last.author_name, by_client: item.last.from_client?, body: item.last.excerpt(Collab::ChatInbox::EXCERPT), created_at: item.last.created_at.iso8601 },
              url: "#{origin}#{item.channel.path}"
            }
          end,
          feedback_online: user.feedbacks.shipped_unseen.includes(:map).limit(10).map do |feedback|
            {
              feedback_id: feedback.id, message: feedback.message.squish.truncate(Collab::ChatInbox::EXCERPT),
              what_changed: feedback.what_changed, online_at: feedback.shipped_at.iso8601,
              map: feedback.map && { id: feedback.map.id, name: feedback.map.name },
              try_url: "#{origin}#{feedback.try_path}"
            }.compact
          end,
          channels: { bell: user.chat_notify_app, email: user.comment_emails, phone: user.chat_notify_push, phones: user.push_devices.count },
          frost_alerts: user.frost_alerts.includes(:map).map { { map_id: _1.map_id, map_name: _1.map.name, days_ahead: _1.days_ahead } },
          email_delay_minutes: (Collab::ChatDigest::DELAY / 60).to_i,
          settings_url: "#{origin}/account#notifications"
        }
      end

      private
        def summarize_result(data) = { maps: data[:unread].size, channels: data[:team_channels_unread].size, clients: data[:clients_unread].size }
    end
  end
end

module Mcp
  module Tools
    # « Messages »: every conversation the person takes part in, the channels
    # of their teams (TeamChannel) and one per project (the map's own
    # discussion), with what is unread and the last message; a project the
    # person edits also has its client channel (`with_client`). Read one with
    # list_discussion. Read only: the AI does not speak there.
    class ListChannels < Base
      arguments(properties: {})
      hints

      def perform
        rooms = Collab::Rooms.new(user)
        return { available: false, teams: [], projects: [], requests: [], url: "#{origin}/messages" } unless rooms.available?

        data = rooms.as_json
        {
          available: true,
          teams: data[:teams].map do |team|
            {
              id: team[:id], name: team[:name], channels_in_plan: team[:channelsAllowed],
              channels: team[:channels].map do |room|
                names = team[:members].select { |member| room[:memberIds]&.include?(member[:id]) }.map { |member| member[:name] }
                { channel_id: room[:id], name: room[:name], general: room[:general], private: room[:restricted], archived: room[:archived], people: (names if room[:restricted]) }.compact.merge(summary(room))
              end
            }
          end,
          projects: data[:projects].map { |room| { map_id: room[:id], name: room[:name], address: room[:address], team: room[:teamName], open: room[:open], with_client: with_client(room[:client]) }.compact.merge(summary(room)) },
          requests: data[:requests].map { |request| { request_id: request[:id], name: request[:name], account: request[:teamName], last_message: request[:last]&.slice(:author, :body, :at), url: "#{origin}#{request[:url]}" } },
          url: "#{origin}/messages"
        }
      end

      private
        def with_client(side)
          side && { open: side[:open], people: side[:people] }.merge(summary(side))
        end

        def summary(room)
          { unread: room[:unread], mentions: room[:mentions], last_message: room[:last]&.slice(:author, :body, :at), url: "#{origin}#{room[:url]}" }
        end

        def summarize_result(data) = { teams: data[:teams].size, projects: data[:projects].size }
    end
  end
end

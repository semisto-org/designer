module Collab
  # « Messages »: every discussion one person takes part in, on one page
  # (Eric's feedback n° 31, Michael, 2026-12-24): the channels of their teams
  # (TeamChannel) and one channel per project, which is the map's own
  # discussion, plus the requests that are not a map yet and have a thread.
  #
  # A project the person edits has a second side, « Avec le client »
  # (ClientChannel), carried by its room (`client`).
  #
  # Who has it: the professional plans, and whoever works with them, a member
  # of a team on Team or a guest in the discussion of a Pro or Team map.
  # Answering there is free.
  #
  # `here`: what this site's page keeps for someone who follows a team's
  # discussions in My Semisto (HubLink): not that team's maps, unless something was said with
  # their client, which is only here, nor its channels nobody wrote in. `with`:
  # the id of a map whose client's side is open, said or not.
  class Rooms
    EXCERPT = 90
    MAX_REQUESTS = 30

    def self.available_to?(user) = new(user).available?

    def initialize(user, here: false, with: nil)
      @user = user
      @with = with
      @here = here
      @inbox = ChatInbox.new(user)
    end

    # Where the « Messages » button leads: My Semisto (its address) for someone
    # who follows everything there, this site's page otherwise (nil).
    def self.elsewhere_for(user)
      hub = ChatInbox.new(user).hub_team_ids
      return if hub.empty? || new(user).kept_here?
      Providers::MySemisto.messages_url
    end

    # Something they only find here: said on a map of nobody's hub, with a
    # client, in a channel, or about a request.
    def kept_here?
      others = Map.where(id: @inbox.maps.select(:id))
      others = others.where(organization_id: nil).or(others.where.not(organization_id: hub_team_ids))
      ClientMessage.visible.joins(:client_channel).exists?(client_channels: { map_id: ClientChannel.maps_read_by(@user).select(:id) }) ||
        TeamMessage.visible.exists?(team_channel_id: TeamChannel.readable_by(@user).select(:id)) ||
        Comment.visible.exists?(commentable_type: "Map", map_id: others.select(:id)) || requests.any?
    end

    def in_hub?(map) = hub_team_ids.include?(map.organization_id)

    # Asked on every page (User#as_inertia): the cheap answers first, then one
    # look per payer, never per map.
    def available?
      return true if @user.entitlements.messages?
      return true if teams.any?(&:channels_allowed?)
      # A team that left the plan: what was written stays readable.
      return true if teams.any? && TeamMessage.visible.where(team_channel_id: TeamChannel.readable_by(@user).select(:id)).exists?
      # A plan that ended: what was said with a client stays readable too.
      return true if ClientMessage.visible.joins(:client_channel).exists?(client_channels: { map_id: ClientChannel.maps_read_by(@user).select(:id) })
      one_map_per_payer.any? { |map| Entitlements.for_map(map).messages? }
    end

    def as_json(*)
      { teams: teams.map { |team| team_json(team) }, projects:, requests:, total: @inbox.total, hub: hub_json }
    end

    # The discussions of the maps: the ones open, and the closed ones that
    # still have something to read. The last spoken in come first.
    def projects
      maps = @inbox.maps.includes(:organization, owner: { avatar_attachment: :blob }).to_a
      last = last_comments(maps)
      open = {}
      clients = client_sides(maps)
      maps = maps.select do |map|
        chat_open = open.fetch(payer_key(map)) { open[payer_key(map)] = map.chat_open? }
        chat_open || last.key?(map.id) || clients.key?(map.id)
      end
      maps.reject! { |map| in_hub?(map) && map.id != @with && !clients.dig(map.id, :last) } if @here
      outlines = MapSketch.new(maps).outlines
      unread = @inbox.items.index_by { |item| item.map.id }
      maps.map do |map|
        outline = outlines[map.id]
        # Of a hub's map, only what was said with the client is told here.
        elsewhere = @here && in_hub?(map)
        room_json(*([ unread[map.id], last[map.id] ] unless elsewhere)).merge(
          key: "map:#{map.id}", type: "map", id: map.id, name: map.name, address: map.address,
          teamId: map.organization_id, teamName: map.organization&.name, open: open[payer_key(map)],
          boundary: outline&.dig(:boundary), bbox: outline&.dig(:bbox), url: "/messages/maps/#{map.id}", client: clients[map.id]
        )
      end.sort_by { |room| [ -last_spoken(room), room[:name].downcase ] }
    end

    private
      delegate :hub_team_ids, to: :@inbox

      # What the page says of the discussions followed over there.
      def hub_json
        return unless @here && hub_team_ids.any? && Providers::MySemisto.messages_url
        { url: Providers::MySemisto.messages_url, teams: teams.select { |team| hub_team_ids.include?(team.id) }.map(&:name) }
      end

      def teams
        @teams ||= @user.organizations.includes(:billing_user).order(:name, :id).to_a
      end

      def payer_key(map) = [ map.organization_id, map.owner_id ]

      def one_map_per_payer
        @inbox.maps.select("DISTINCT ON (maps.organization_id, maps.owner_id) maps.*").order(:organization_id, :owner_id)
          .includes(:owner, organization: :billing_user).to_a
      end

      def team_json(team)
        allowed = team.channels_allowed?
        # « Général » waits for everyone; a team without the plan does not get one.
        TeamChannel.general_for(team) if allowed
        channels = TeamChannel.readable_by(@user).where(organization: team).ordered.includes(:channel_members).to_a
        last = TeamMessage.visible.where(team_channel_id: channels.map(&:id)).select("DISTINCT ON (team_channel_id) team_messages.*")
          .order(:team_channel_id, created_at: :desc, id: :desc).includes(:author).index_by(&:team_channel_id)
        channels.select! { |channel| last.key?(channel.id) } unless allowed && !(@here && hub_team_ids.include?(team.id))
        unread = @inbox.channel_items.index_by { |item| item.channel.id }
        admin = team.admin?(@user)
        {
          id: team.id, name: team.name, admin:, channelsAllowed: allowed && !(@here && hub_team_ids.include?(team.id)),
          members: team.users.includes(avatar_attachment: :blob).sort_by { |u| u.display_name.downcase }.map { |u| { id: u.id, name: u.display_name, avatarUrl: u.avatar_url } },
          channels: channels.map do |channel|
            room_json(unread[channel.id], last[channel.id]).merge(
              key: "channel:#{channel.id}", type: "channel", id: channel.id, name: channel.name, teamId: team.id, teamName: team.name,
              general: channel.general?, restricted: channel.restricted?, archived: channel.archived?, open: allowed && !channel.archived?,
              memberIds: channel.restricted? ? channel.channel_members.map(&:user_id) : nil,
              manageable: !channel.general? && (channel.created_by_id == @user.id || admin), url: channel.path
            )
          end
        }
      end

      def room_json(item = nil, last = nil)
        {
          unread: item&.unread || 0, mentions: item&.mentions || 0,
          last: last && { author: last.author_name, mine: last.written_by?(@user), body: last.excerpt(EXCERPT), at: last.created_at.iso8601 }
        }
      end

      # When a project was last spoken in, on either side.
      def last_spoken(room)
        [ room[:last], room.dig(:client, :last) ].compact.map { |last| Time.iso8601(last[:at]).to_i }.max || 0
      end

      # { map_id => the client's side }, for the maps the person edits whose
      # plan has it, or had it and left something to read.
      def client_sides(maps)
        mine = ClientChannel.maps_read_by(@user, Map.where(id: maps.map(&:id))).pluck(:id).to_set
        channels = ClientChannel.where(map_id: mine.to_a).index_by(&:map_id)
        last = ClientMessage.visible.where(client_channel_id: channels.values.map(&:id)).select("DISTINCT ON (client_channel_id) client_messages.*")
          .order(:client_channel_id, created_at: :desc, id: :desc).includes(:author, :client_guest).index_by(&:client_channel_id)
        guests = ClientGuest.active.where(client_channel_id: channels.values.map(&:id)).order(:id).group_by(&:client_channel_id)
        unread = @inbox.client_items.index_by { |item| item.channel.map_id }
        allowed = {}
        maps.each_with_object({}) do |map, sides|
          next unless mine.include?(map.id)
          channel = channels[map.id]
          open = allowed.fetch(payer_key(map)) { allowed[payer_key(map)] = Entitlements.for_map(map).client_channel? }
          next unless open || last.key?(channel&.id)
          sides[map.id] = room_json(unread[map.id], last[channel&.id]).merge(
            key: "client:#{map.id}", open: open && !map.archived?, url: "/messages/maps/#{map.id}/client", people: Array(guests[channel&.id]).map(&:name)
          )
        end
      end

      def last_comments(maps)
        Comment.visible.where(commentable_type: "Map", map_id: maps.map(&:id)).select("DISTINCT ON (map_id) comments.*")
          .order(:map_id, created_at: :desc, id: :desc).includes(:author, :agent).index_by(&:map_id)
      end

      # Requests still open, without a map, that the team already talks about
      # (ProjectRequestMessage): read and answered on the request's own page.
      def requests
        forms = RequestForm.where(owner: @user).or(RequestForm.where(owner_type: "Organization", owner_id: teams.map(&:id)))
        list = ProjectRequest.where(request_form_id: forms.select(:id), map_id: nil, status: ProjectRequest::OPEN_STATUSES)
          .where(id: ProjectRequestMessage.select(:project_request_id)).newest_first.limit(MAX_REQUESTS).includes(request_form: :owner).to_a
        last = ProjectRequestMessage.where(project_request_id: list.map(&:id)).select("DISTINCT ON (project_request_id) project_request_messages.*")
          .order(:project_request_id, created_at: :desc, id: :desc).includes(:author).index_by(&:project_request_id)
        list.map do |request|
          message = last[request.id]
          {
            id: request.id, name: request.name, address: request.address, teamName: request.request_form.display_name,
            last: message && { author: message.author&.display_name, mine: message.author_id == @user.id, body: MessageFormat.excerpt(message.body, EXCERPT), at: message.created_at.iso8601 },
            url: "/request_forms/#{request.request_form_id}/requests/#{request.id}"
          }
        end
      end
  end
end

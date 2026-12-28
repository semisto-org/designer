# What a hub's app (My Semisto) reads and writes for one of its people: the
# discussions of the maps of its team (HubLink), each with its two sides, the
# team's and the client's (ClientChannel). Server to server, so nothing here sets
# or reads a session.
#
# `X-Member-Emails` names the person, by the addresses they confirmed over
# there. It has to be one member of the team; every right is then theirs, as
# if they had opened the map here.
module Api
  module Hub
    class BaseController < ActionController::API
      include ServesStoredFiles
      include ActiveStorage::SetCurrent

      EMAILS_MAX = 10

      before_action :authenticate_hub
      before_action :set_member
      around_action :in_their_language

      rescue_from(ActiveRecord::RecordNotFound) { refuse("not_found", :not_found) }

      private
        def authenticate_hub
          @link = HubLink.authenticate(request.authorization.to_s[/\ABearer (.+)\z/, 1])
          return refuse("invalid_key", :unauthorized) unless @link
          @link.record_use!
        end

        # Two accounts here for one person over there: nobody guesses which.
        def set_member
          emails = request.headers["X-Member-Emails"].to_s.split(",").map { _1.strip.downcase }.reject(&:blank?).first(EMAILS_MAX)
          found = @link.organization.users.where(email_address: emails).limit(2).to_a
          return refuse(found.empty? ? "unknown_member" : "several_members", :forbidden) unless found.one?
          @member = found.first
          @member.organization_memberships.find_by(organization_id: @link.organization_id)&.seen_in_hub!
        end

        # The team's maps whose discussion the person takes part in.
        def maps = Collab::ChatInbox.new(@member).maps.where(organization_id: @link.organization_id)

        # The side comes from the route, never from the request: words meant for the
        # team cannot be sent to a client by a stray parameter.
        def client_side? = request.path_parameters[:side] == "client"

        # The map, and which of its two conversations: the map itself (its team's), or
        # its client channel, for whoever may see it.
        def set_room
          @map = maps.find(params[:map_id])
          raise ActiveRecord::RecordNotFound if client_side? && !ClientChannel.shown_to?(@member, @map)
          @room = client_side? ? ClientChannel.for(@map) : @map
        end

        # As the map shows it, without the addresses that need a session here.
        def message_json(message)
          json = serializer.call(message).except(:agentRun)
          json[:byEmail] = message.email_message_id.present? if client_side? && !message.deleted?
          json[:voice] = json[:voice].except(:url) if json[:voice]
          json[:document] = json[:document].except(:previewUrl, :downloadUrl) if json[:document]
          json
        end

        def show(message, status = :ok) = render(json: { member: { id: @member.id }, message: message_json(message) }, status:)

        def in_their_language(&) = I18n.with_locale(@member.try(:locale).presence || I18n.default_locale, &)

        def serializer = @serializer ||= client_side? ? Collab::ClientMessageSerializer.new(@room, @member) : Collab::CommentSerializer.new(@map, @member)

        def refuse(code, status, **details) = render(json: { code:, **details }, status:)
    end
  end
end

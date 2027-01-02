# Who is on a map right now (« présence »), for people working together on
# a video call. Nothing is stored (beyond MapPresence's minute-long note in
# the cache, for « Mes cartes »): each open tab says where it is (`here`:
# the page, the element it selected) every few seconds and when that
# changes, and the others forget a tab they no longer hear from. The name
# and picture always come from the server, never from the tab.
#
# Following someone (« Suivre sa vue », « Voir son curseur ») is asked with
# `watch`; only then does the followed tab send its view and cursor
# (`move`), so nobody streams their mouse to an empty room.
class MapPresenceChannel < ApplicationCable::Channel
  # The view the tab shows: « map », or one of the project views (palette, photos…).
  PAGE = /\A[a-z_]{1,20}\z/
  SEASONS = %w[winter spring summer autumn].freeze

  def subscribed
    map = Map.active.find_by(id: params[:map_id])
    return reject unless map&.viewable_by?(current_user)
    @map = map
    stream_for @map
  end

  def unsubscribed
    return unless @map
    relay(type: "leave")
    MapPresence.forget(@map.id, client)
  end

  def here(data)
    return unless @map
    page = data["page"].to_s.match?(PAGE) ? data["page"] : "map"
    # `device`: « phone » for the phone app (no cursor there, the view follows the terrain).
    relay(type: "here", page:, selectedId: integer(data["selectedId"]), focus: data["focus"].is_a?(String) ? data["focus"].first(120) : nil,
      device: data["device"] == "phone" ? "phone" : nil)
    # For « Mes cartes »: who is on which map (MapPresence, a minute at most).
    MapPresence.record(@map.id, client:, user: person, page:)
  end

  # `moment`: the year and the season the 3D shows, which go with the view.
  def move(data)
    relay({ type: "move", view: view(data["view"]), cursor: coordinates(data["cursor"]), moment: moment(data["moment"]) }.compact)
  end

  # « Regarde ici » : show the others a spot on the map (`point`) or a row
  # of a view (`focus`, as in `here`). Sent once, kept nowhere.
  def look(data)
    page = data["page"].to_s.match?(PAGE) ? data["page"] : "map"
    relay(type: "look", page:, point: coordinates(data["point"]), focus: data["focus"].is_a?(String) ? data["focus"].first(120) : nil)
  end

  def watch(data)
    relay(type: "watch", target: data["target"].to_s.first(64), view: data["view"] == true, cursor: data["cursor"] == true)
  end

  private
    # A tab that was turned away (gone or archived map, no access) can still
    # send a message before it hears so: it reaches nobody.
    def relay(payload)
      return unless @map
      MapPresenceChannel.broadcast_to(@map, payload.merge(client:, user: person))
    end

    def client = params[:client].to_s.first(64)

    def person
      @person ||= { id: current_user.id, name: current_user.display_name, avatarUrl: current_user.avatar_url }
    end

    def integer(value)
      Integer(value) if value.present?
    rescue ArgumentError, TypeError
      nil
    end

    def coordinates(value)
      return unless value.is_a?(Array) && value.size == 2 && value.all? { |v| v.is_a?(Numeric) && v.to_f.finite? }
      lng, lat = value.map(&:to_f)
      [ lng, lat ] if lng.between?(-180, 180) && lat.between?(-90, 90)
    end

    def view(value)
      return unless value.is_a?(Hash) && (center = coordinates(value["center"]))
      { center:, zoom: number(value["zoom"], 0, 24), bearing: number(value["bearing"], -360, 360), pitch: number(value["pitch"], 0, 85) }
    end

    def moment(value)
      return unless value.is_a?(Hash) && SEASONS.include?(value["season"])
      { year: number(value["year"], 0, 60), season: value["season"] }
    end

    def number(value, min, max)
      value.is_a?(Numeric) && value.to_f.finite? ? value.to_f.clamp(min, max) : min.clamp(0, max)
    end
end

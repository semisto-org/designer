# « La balade » as the client opens it: GET /walk/:token, no account, never
# indexed. The token is the permission, checked at every request against the
# guest who was given it: taken back, the page, its relief and its files stop
# together. Everything comes from the frozen edition (ClientWalkEdition); what
# the client answers goes to their conversation with the team (Clients::Post),
# and shows again to the browser that wrote it, with the team's reply (Walks::Said).
class ClientWalksController < ApplicationController
  include ServesClientWalk

  allow_unauthenticated_access
  before_action :require_walk
  # Per link: whoever holds it writes a few answers, not a flood.
  rate_limit to: 10, within: 1.minute, only: :answer, by: -> { params[:token] }, with: -> { wait(1.minute, "rate_limited") }, name: "minute"
  rate_limit to: 60, within: 1.day, only: :answer, by: -> { params[:token] }, with: -> { wait(1.day, "enough_today") }, name: "day"

  ANSWER_LENGTH = 2000

  def show
    guest.update_column(:locale, params[:lang]) if self.class.locale_codes.include?(params[:lang]) && guest.locale != params[:lang]
    @private_page = true
    response.set_header("Cache-Control", "private, no-store")
    render inertia: "client_walks/show", props: walk_props(
      edition, guest:, host: Walks::Said.called(channel.host_for(guest)), open: channel.chat_open?, said: said.as_json,
      file: ->(kind) { client_walk_file_path(guest.walk_token, kind) }, around: ->(kind) { client_walk_around_path(guest.walk_token, kind) }
    )
  end

  def file = send_walk_file(edition, params[:kind])
  def around = send_walk_around(edition, params[:kind])

  # { answer: { body, lng, lat } }: words, and the place they speak of.
  def answer
    return render(json: { message: t("relief_walk.page.errors.closed") }, status: :forbidden) unless channel.chat_open?
    asked = params.require(:answer).permit(:body, :lng, :lat)
    body = asked[:body].to_s.strip
    return render(json: { message: t("relief_walk.page.errors.empty") }, status: :unprocessable_entity) if body.empty?
    return render(json: { message: t("relief_walk.page.errors.too_long", count: ANSWER_LENGTH) }, status: :unprocessable_entity) if body.length > ANSWER_LENGTH
    place = [ asked[:lng], asked[:lat] ].map { Float(_1, exception: false) }
    message = Clients::Post.new(guest, body:, location: (place if place.all?)).call
    guest.update_column(:last_read_at, Time.current)
    said.remember!(message)
    # Their own words and nothing of the conversation: a link lent to a neighbour does not open it.
    render json: { id: message.id, body: message.body, location: message.lnglat }, status: :created
  rescue ActiveRecord::RecordInvalid
    render json: { message: t("relief_walk.page.errors.refused") }, status: :unprocessable_entity
  end

  private
    def guest
      return @guest if defined?(@guest)
      @guest = ClientGuest.active.includes(client_channel: :map).find_by(walk_token: params[:token].to_s)
    end

    def channel = guest.client_channel
    def said = @said ||= Walks::Said.new(guest, cookies)

    # As long as the count can last: whoever waits that long is heard.
    def wait(within, words)
      response.set_header("Retry-After", within.to_i.to_s)
      render json: { message: t("relief_walk.page.errors.#{words}") }, status: :too_many_requests
    end

    def edition = @edition ||= guest && channel.map.client_walk&.shared

    def require_walk
      return if edition
      response.set_header("Cache-Control", "private, no-store")
      return head(:gone) unless action_name == "show"
      @private_page = true
      render inertia: "client_walks/gone", status: :gone
    end

    # The page speaks the language they were invited in, theirs alone.
    def page_locale = guest&.locale
    def remember_locale(_code) = nil
end

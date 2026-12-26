# Past storms replayed on a territory's land (TerritoryStorm), for the
# members of its team: where one stands, the asking of it by an editor, and
# its water hour by hour.
class Territories::StormsController < ApplicationController
  include TerritoryScoped

  # Playing a storm twice reads a hundred sheets.
  rate_limit to: 1000, within: 1.minute, only: %i[sheet plants], by: -> { Current.user&.id || request.remote_ip }, with: -> { head :too_many_requests }

  before_action :set_territory
  before_action :require_territory_editor!, only: :create

  def show
    state = status.of(params[:storm])
    return head(:not_found) unless state

    no_store
    render json: state
  end

  def create
    return head(:not_found) unless status.of(params[:storm])
    return render(json: { message: t("territories.errors.storm_unavailable") }, status: :unprocessable_entity) unless status.land? && (scenario == "as_is" || status.of(params[:storm])[scenario.to_sym])

    @territory.storms.find_or_create_by!(storm: params[:storm], scenario:).request!(Current.user)
    render json: Flood::Status.new(@territory).of(params[:storm]), status: :accepted
  end

  def sheet
    serve(params[:sheet].in?(%w[seen plan]) ? "application/geo+json" : "application/octet-stream") { |storm| storm.sheet(params[:sheet]) }
  end

  # The trees and shrubs a scenario plants, as the maquette's trees.
  def plants
    serve("application/octet-stream") { |storm| storm.plants(params.values_at(:z, :x, :y).join("/")) }
  end

  private
    def scenario = TerritoryStorm::SCENARIOS.include?(params[:scenario]) ? params[:scenario] : "as_is"

    def serve(type)
      storm = TerritoryStorm.light.find_by(territory_id: @territory.id, storm: params[:storm], scenario:)
      bytes = yield(storm) if storm
      # An address of an older version is not kept.
      params[:v] == storm&.version ? expires_in(1.year, public: false, immutable: true) : no_store
      return head(:no_content) unless bytes

      response.headers["Content-Encoding"] = "gzip"
      send_data bytes, type:, disposition: "inline"
    end

    def status = @status ||= Flood::Status.new(@territory)
end

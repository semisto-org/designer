# The detailed model of a territory's commune (TerritoryModel), for the
# members of its team: where its build stands, a build or an update asked by
# an editor, and its tiles.
class Territories::ModelsController < ApplicationController
  include TerritoryScoped

  # A page that turns around the commune reads hundreds of small tiles.
  rate_limit to: 3000, within: 1.minute, only: :tile, by: -> { Current.user&.id || request.remote_ip }, with: -> { head :too_many_requests }

  before_action :set_territory
  before_action :require_territory_editor!, only: :create

  TYPES = { "ground" => "image/png" }.freeze

  def show
    no_store
    render json: status.as_json || { status: "none" }
  end

  def create
    return render(json: { message: t("territories.errors.model_unavailable") }, status: :unprocessable_entity) unless status.available?

    (@territory.model || @territory.create_model!).request!(Current.user)
    render json: Maquette::Status.new(@territory).as_json, status: :accepted
  end

  def tile
    model = TerritoryModel.light.find_by(territory_id: @territory.id)
    bytes = model&.tile(*params.values_at(:kind, :z, :x, :y))
    # The address carries the model's version, so a tile never changes; an
    # address of an older version is not kept.
    current = params[:v] == model&.version
    current ? expires_in(1.year, public: false, immutable: true) : no_store
    return head(:no_content) unless bytes

    response.headers["Content-Encoding"] = "gzip" unless TYPES.key?(params[:kind])
    send_data bytes, type: TYPES.fetch(params[:kind], "application/octet-stream"), disposition: "inline"
  end

  private
    def status = @status ||= Maquette::Status.new(@territory)
end

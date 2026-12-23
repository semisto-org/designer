# Elevation tiles for a territory's « maquette »: GET /terrain-tiles/:z/:x/:y
# (Providers::TerrainTiles). Signed-in only, so the relay is no open proxy;
# rate limited per account. Upstream failures answer 502 (the maquette then
# stays flat), tiles out of range 404.
class TerrainTilesController < ApplicationController
  rate_limit to: 1200, within: 1.minute, by: -> { Current.user&.id || request.remote_ip }, with: -> { head :too_many_requests }

  BROWSER_TTL = 30.days

  def show
    z, x, y = params.values_at(:z, :x, :y).map(&:to_i)
    tile = Providers::TerrainTiles.build.fetch(z, x, y)
    expires_in BROWSER_TTL, public: false
    send_data tile.body, type: tile.content_type, disposition: "inline"
  rescue Providers::TerrainTiles::OutOfRange
    head :not_found
  rescue Providers::GeoHttp::Forbidden => error
    Rails.logger.warn("[terrain-tiles] #{error.message}")
    head :forbidden
  rescue Providers::GeoHttp::Unavailable => error
    Rails.logger.info("[terrain-tiles] #{z}/#{x}/#{y}: #{error.message}")
    no_store
    head :bad_gateway
  end
end

# Heights of the trees for a territory's « maquette »: GET
# /canopy-tiles/:z/:x/:y (Providers::CanopyHeight#tile), a greyscale PNG of
# 512 px, one grey level per metre. Signed-in only and rate limited, like
# TerrainTilesController. Where the dataset has nothing, 204: the maquette
# then keeps the bare relief, as it does when the service is down (502).
class CanopyTilesController < ApplicationController
  rate_limit to: 1200, within: 1.minute, by: -> { Current.user&.id || request.remote_ip }, with: -> { head :too_many_requests }

  BROWSER_TTL = 30.days
  CACHE_TTL = 90.days

  def show
    z, x, y = params.values_at(:z, :x, :y).map(&:to_i)
    return head :not_found unless Providers::CanopyHeight::TILE_ZOOMS.cover?(z) && Providers::TileMath.valid?(z, x, y)

    png = Rails.cache.fetch([ "canopy_tiles/v1", z, x, y ].join("/"), expires_in: CACHE_TTL) do
      heights = Providers::CanopyHeight.build.tile(z, x, y)
      heights ? GreyPng.encode(heights, Providers::CanopyHeight::TILE_PIXELS, Providers::CanopyHeight::TILE_PIXELS) : ""
    end
    expires_in BROWSER_TTL, public: false
    png.empty? ? head(:no_content) : send_data(png, type: "image/png", disposition: "inline")
  rescue Providers::CanopyHeight::Unavailable => error
    Rails.logger.info("[canopy-tiles] #{z}/#{x}/#{y}: #{error.message}")
    no_store
    head :bad_gateway
  end
end

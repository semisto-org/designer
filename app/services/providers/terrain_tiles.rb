# Elevation tiles for the « maquette » of a territory: the whole commune and
# its neighbours in relief, coarse but seamless across Europe. One provider
# behind a small stable interface:
#
#   tiles = Providers::TerrainTiles.build
#   tiles.available?          # false when TERRAIN_TILES_PROVIDER=none
#   tiles.fetch(12, 2110, 1380) # => Tile (PNG, terrarium encoding)
#
# Default: Mapzen's Terrain Tiles on the AWS open data registry (terrarium
# PNG, free, no key, commercial use allowed with attribution; in Europe
# mostly EU-DEM and SRTM, about 30 m). The browser never reaches the bucket:
# tiles come through our server (TerrainTilesController) and are cached, so
# the visitor's address stays with us.
#
# Configured by ENV:
# - TERRAIN_TILES_PROVIDER: terrarium (default) | none
# - TERRAIN_TILES_URL: a {z}/{x}/{y} template of terrarium tiles (its host
#   must be in Providers::GeoHttp::RELAY_HOSTS or MAP_RELAY_EXTRA_HOSTS)
module Providers
  class TerrainTiles
    class OutOfRange < StandardError; end

    Tile = Data.define(:body, :content_type)

    DEFAULT_URL = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png".freeze
    ENCODING = "terrarium".freeze
    # Enough for a commune seen whole (a tile at z14 is ~10 m per pixel);
    # MapLibre stretches the last level when one zooms closer.
    MAX_ZOOM = 14
    TTL = 90.days
    MAX_BYTES = 2.megabytes
    ATTRIBUTION = '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain Tiles</a> ' \
                  "(EU-DEM © Copernicus, SRTM © NASA)".freeze

    def self.build(env = ENV)
      name = env.fetch("TERRAIN_TILES_PROVIDER", "terrarium").to_s.strip.downcase
      return new(nil) unless name == "terrarium"
      new(env["TERRAIN_TILES_URL"].presence || DEFAULT_URL)
    end

    def initialize(url)
      @url = url
    end

    def available? = @url.present?
    def encoding = ENCODING
    def max_zoom = MAX_ZOOM
    def attribution = ATTRIBUTION

    def fetch(z, x, y)
      raise OutOfRange unless available? && TileMath.valid?(z, x, y) && z <= MAX_ZOOM

      upstream = @url.gsub("{z}", z.to_s).gsub("{x}", x.to_s).gsub("{y}", y.to_s)
      GeoHttp.ensure_allowed!(upstream)
      cached = Rails.cache.fetch([ "terrain_tiles", Digest::SHA1.hexdigest(@url)[0, 8], z, x, y ].join("/"), expires_in: TTL) do
        response = GeoHttp.get(upstream, headers: { "Accept" => "image/png" })
        body = response.body.to_s
        raise GeoHttp::Unavailable, "not a PNG" unless body.start_with?("\x89PNG".b)
        raise GeoHttp::Unavailable, "tile too large" if body.bytesize > MAX_BYTES
        body.b
      end
      Tile.new(body: cached, content_type: "image/png")
    end
  end
end

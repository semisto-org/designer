module Boundaries
  # The outline of a map as its 3D view changes it, one gesture after the
  # other: drawn around, a corner pulled, a parcel touched (added, or taken
  # out when it was in). Each gesture says what outline it was made on
  # (`was`, the seal of the one the page shows): when someone changed it
  # meanwhile, nothing is written over them (Clash). `lock_version` cannot
  # say that: every element drawn on the map moves it.
  class Outline
    class Error < StandardError; end
    class Clash < Error; end

    # More corners than any land: a file, not a hand.
    MOST_POINTS = 5_000

    Touched = Data.define(:parcel, :added)

    def initialize(map, cadastre: nil)
      @map = map
      @cadastre = cadastre
    end

    # The outline in one short word, the same as long as it does not change.
    def seal
      @map.boundary ? Digest::SHA256.hexdigest(@map.boundary.as_text)[0, 16] : "none"
    end

    # geometry: GeoJSON (Polygon, MultiPolygon) or nil for no outline at all.
    def draw(geometry, was:, parcels: [])
      write(was) { [ clean(geometry), Array(parcels).map(&:to_s).first(ParcelUnion::MAX_PARCELS) ] }
    end

    # The parcel under a point joins the outline, or leaves it.
    def touch(lng, lat, was:)
      raise Error, I18n.t("map_data.parcels.errors.unavailable") unless @cadastre
      parcel = @cadastre.parcel_at(lng, lat) || raise(Error, I18n.t("relief_start.errors.no_parcel"))
      added = nil
      write(was) do
        added = @map.parcels.exclude?(parcel.capakey)
        raise Error, I18n.t("map_data.parcels.errors.too_many", count: ParcelUnion::MAX_PARCELS) if added && @map.parcels.size >= ParcelUnion::MAX_PARCELS
        added ? joined(parcel) : taken_out(parcel)
      end
      Touched.new(parcel:, added:)
    rescue Providers::GeoHttp::Error
      raise Error, I18n.t("map_data.parcels.errors.unreachable")
    end

    private
      def write(was)
        @map.with_lock do
          raise Clash, I18n.t("relief_start.errors.clash") unless was.to_s == seal
          boundary, parcels = yield
          @map.update!(boundary:, parcels:)
        end
        @map
      rescue GeometryUnion::Empty, ActiveRecord::RecordInvalid
        raise Error, I18n.t("relief_start.errors.outline")
      end

      def joined(parcel)
        [ GeometryUnion.call([ @map.geometry_geojson(:boundary), parcel.geometry ].compact), @map.parcels + [ parcel.capakey ] ]
      end

      def taken_out(parcel)
        [ GeometryUnion.without(@map.geometry_geojson(:boundary), parcel.geometry), @map.parcels - [ parcel.capakey ] ]
      end

      # As it was drawn when it is a sound polygon; mended when it crosses itself.
      def clean(geojson)
        return nil if geojson.blank?
        raise Error, I18n.t("relief_start.errors.outline") unless geojson["type"].in?(%w[Polygon MultiPolygon]) && points_of(geojson).between?(4, MOST_POINTS)

        geometry = Map.parse_geojson(geojson)
        raise Error, I18n.t("relief_start.errors.outline") if geometry.nil? || geometry.empty?
        geometry.valid? ? RGeo::GeoJSON.encode(geometry) : GeometryUnion.call([ geojson ])
      rescue RGeo::Error::RGeoError, NoMethodError, TypeError
        raise Error, I18n.t("relief_start.errors.outline")
      end

      def points_of(geojson) = Array(geojson["coordinates"]).flatten.size / 2
  end
end

module ReliefBench
  # The outside world of the 3D bench, for the journeys that start from an
  # address (no outline, no place): the address search, the elevation
  # service and its photo, the cadastre and OpenStreetMap, all answering from
  # the invented land (ReliefBench::Land) in the time the real ones take, or
  # failing on demand. This machine may be offline, and a public service is
  # not there to be tested on.
  #
  #   RELIEF_BENCH=1 bin/rails s          # config/initializers/relief_bench.rb
  #
  # Each service has a delay (s) and may fail, read at every call from
  # tmp/relief_bench/world.json, so a script changes the weather while the
  # page is open:
  #
  #   { "elevation": { "delay": 6 }, "photo": { "fail": true }, "cadastre": { "delay": 0.2 } }
  #
  # "elevation": { "key": "copernicus_dem" } answers as Europe's coarse model.
  #
  # Development only: nothing here is loaded otherwise, and `install` refuses.
  module World
    FILE = Rails.root.join("tmp/relief_bench/world.json")
    CACHE = Rails.root.join("tmp/relief_bench/cache")
    # Seconds one answer takes, by service, when the file does not say (the SPW: 2 to 9 s for 20,000 points).
    DELAYS = { "elevation" => 2.0, "photo" => 1.0, "cadastre" => 0.4, "geocoder" => 0.5, "openstreetmap" => 1.5 }.freeze

    module_function

    def install
      raise "Development only" unless Rails.env.development?

      Providers::Elevation.singleton_class.prepend(Fakes::Elevation)
      Providers::Cadastre.singleton_class.prepend(Fakes::Cadastre)
      Providers::Geocoder.singleton_class.prepend(Fakes::Geocoder)
      Providers::Buildings.singleton_class.prepend(Fakes::Buildings)
      Providers::BuildingModels.singleton_class.prepend(Fakes::Nothing)
      Providers::RoadEdges.singleton_class.prepend(Fakes::Nothing)
      Providers::Roads.singleton_class.prepend(Fakes::Roads)
    end

    def settings(service)
      said = JSON.parse(File.read(FILE))[service]
      said.is_a?(Hash) ? said : {}
    rescue Errno::ENOENT, JSON::ParserError
      {}
    end

    # Takes its time, then answers or fails with `error`.
    def answer(service, error)
      said = settings(service)
      sleep((said["delay"] || DELAYS.fetch(service)).to_f)
      raise error, "the bench said no (#{service})" if said["fail"]

      yield
    end

    # The formulas are slow in Ruby, and the time an answer takes is the delay's business: worked out once.
    def once(*key)
      path = CACHE.join(Digest::SHA256.hexdigest(key.inspect))
      return Marshal.load(File.binread(path)) if path.exist? # rubocop:disable Security/MarshalLoad

      yield.tap do |value|
        FileUtils.mkdir_p(CACHE)
        File.binwrite("#{path}.#{Process.pid}.#{Thread.current.object_id}", Marshal.dump(value))
        File.rename("#{path}.#{Process.pid}.#{Thread.current.object_id}", path)
      end
    end

    # The land behind the interface of an elevation provider, in requests as large as the SPW's.
    class Elevation
      def initialize = @land = Land.new

      delegate :label, :attribution, :dataset?, :dataset_label, to: :@land
      def key = World.settings("elevation")["key"] || @land.key
      def chunk_size = 20_000
      def threads = 3

      def sample(name, points, extent)
        World.answer("elevation", Providers::ArcgisElevation::Error) do
          World.once(:sample, name.to_sym, points.first, points.last, points.size) { @land.sample(name, points, extent) }
        end
      end

      def texture(extent, max_px: Land::TEXTURE_MAX_PX)
        World.answer("photo", Providers::ArcgisElevation::Error) do
          World.once(:texture, extent.west, extent.north, extent.step, extent.cols, extent.rows, max_px) { @land.texture(extent, max_px:) }
        end
      end
    end

    # The parcels of the bench: three make its land, four are around, the lane has none.
    class Cadastre
      PARCELS = {
        "BENCH 128 A" => [ "Section B n° 128A", [ [ -78, 56 ], [ -40, 61 ], [ -12, 63.8 ], [ -10, 22 ], [ -82.05, 22 ] ] ],
        "BENCH 128 B" => [ "Section B n° 128B", [ [ -12, 63.8 ], [ 0, 65 ], [ 38, 67 ], [ 66, 65 ], [ 71, 20 ], [ -10, 22 ] ] ],
        "BENCH 131" => [ "Section B n° 131", [ [ -82.05, 22 ], [ -10, 22 ], [ 71, 20 ], [ 64, -30 ], [ 30, -46 ], [ -12, -52 ], [ -54, -46 ], [ -80, -28 ], [ -83, 14 ] ] ],
        "BENCH 132" => [ "Section B n° 132", [ [ 66, 65 ], [ 150, 62 ], [ 155, -30 ], [ 64, -30 ], [ 71, 20 ] ] ],
        "BENCH 126" => [ "Section B n° 126", [ [ -78, 56 ], [ -82.05, 22 ], [ -83, 14 ], [ -80, -28 ], [ -130, -30 ], [ -133, 52 ] ] ],
        "BENCH 140" => [ "Section B n° 140", [ [ -130, -30 ], [ -80, -28 ], [ -54, -46 ], [ -12, -52 ], [ 30, -46 ], [ 64, -30 ], [ 155, -30 ], [ 150, -150 ], [ -130, -150 ] ] ],
        "BENCH 97" => [ "Section A n° 97", [ [ -133, 86 ], [ 150, 86 ], [ 150, 180 ], [ -133, 180 ] ] ]
      }.freeze

      def parcel_at(lng, lat)
        World.answer("cadastre", Providers::GeoHttp::Unavailable) do
          point = GeoJsonGeometry::FACTORY.point(lng, lat)
          PARCELS.keys.map { |capakey| build(capakey, lng, lat) }.find { |parcel| RGeo::GeoJSON.decode(parcel.geometry, geo_factory: GeoJsonGeometry::FACTORY).contains?(point) }
        end
      end

      def parcel(capakey, lng:, lat:) = PARCELS.key?(capakey) ? build(capakey, lng, lat) : nil

      private
        def build(capakey, lng, lat)
          label, corners = PARCELS.fetch(capakey)
          ring = corners.map { |x, y| Land.lng_lat(x, y) }
          Providers::Cadastre::Parcel.new(capakey:, label:, detail: "Yvoir 4e division", geometry: { "type" => "Polygon", "coordinates" => [ [ *ring, ring.first ] ] }, lng:, lat:)
        end
    end

    class Geocoder
      def available? = true

      def search(_query, region: nil)
        World.answer("geocoder", Providers::Geocoder::Unavailable) do
          lng, lat = Land::CENTER
          [ [ "Rue du Banc 12", lng, lat, 18 ], [ "Rue du Banc", lng + 0.002, lat + 0.0006, 17 ], [ "Dorinne", lng + 0.004, lat - 0.003, 15 ] ].map do |label, x, y, zoom|
            Providers::Geocoder::Result.new(label:, detail: "5530 Yvoir, Belgique", lng: x, lat: y, bbox: nil, zoom:)
          end
        end
      end
    end

    # OpenStreetMap's buildings and roads around the land.
    class Neighbourhood
      def initialize(record, error, rows)
        @record = record
        @error = error
        @rows = rows
      end

      def available? = true
      def attribution = "Voisinage inventé (banc d'essai)"

      def within(**)
        World.answer("openstreetmap", @error) do
          @rows.map { |row| @record.new(**row.transform_keys { |name| name.to_s.underscore.to_sym }.slice(*@record.members)) }
        end
      end
    end

    # What takes the place of each provider's way in.
    module Fakes
      module Elevation
        def for(region, **) = region && World::Elevation.new
      end

      module Cadastre
        def for(_region) = World::Cadastre.new
      end

      module Geocoder
        def build(*) = World::Geocoder.new
      end

      module Buildings
        def build(*) = Neighbourhood.new(Providers::Buildings::Building, Providers::Buildings::Busy, Land.new.buildings_json[:buildings])
      end

      module Roads
        def build(*) = Neighbourhood.new(Providers::Roads::Road, Providers::Roads::Busy, Land.new.roads_json[:roads])
      end

      module Nothing
        def for(*) = nil
      end
    end
  end
end

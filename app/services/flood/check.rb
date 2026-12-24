module Flood
  # How close the storm worked out comes to what was seen and measured, said
  # in shares (the measured values themselves are not ours to publish), and
  # the places where only somebody who was there can say.
  class Check
    # Flooded: more water than this over the land (m).
    WET = 0.1
    # A gauge whose land upstream we get wrong by more tells nothing (share).
    SAME_LAND = 0.15
    # A gauge this near (m) to where most of its water comes in is fed by
    # itself: it proves nothing.
    ITSELF = 1_000
    # Where to go and ask: at most this many places, this large (ha), this deep (m).
    ASKED = 5
    LARGE = 0.3
    DEEP = 0.3
    ZERO = 10_000

    def initialize(land, weather, settings, storm, outline, directory)
      @land = land
      @weather = weather
      @settings = settings
      @storm = storm
      @outline = outline
      @directory = directory
      @hectares = Land::CELL * Land::CELL / 10_000.0
    end

    # The polygons drawn after the flood, in the land's own metres.
    def seen
      @seen ||= @storm["seen"] ? Providers::MapShapes.new(@storm["seen"]).within(@land.box, srid: @land.frame.srid).map(&:rings) : []
    end

    # Hectares of the commune under water each hour, its lakes and canals left out.
    def flooded_ha(hours)
      File.open(path("levels.raw"), "rb") do |file|
        Array.new(hours) { (count((raster(file.read(@land.cols * @land.rows * 2), :ushort) > ZERO + (WET * 1000)) & dry_land & commune) * @hectares).round(1) }
      end
    end

    def most_ha = (count(flooded & dry_land & commune) * @hectares).round(1)

    # The share of the commune the survey covers: nothing is worked out beyond.
    def surveyed_share = (count(surveyed & commune) / [ count(commune), 1 ].max.to_f).round(3)

    def as_json(*)
      { "seen_ha" => (count(drawn) * @hectares).round, "found_share" => share(count(flooded & drawn), count(drawn)), "gauges" => gauges }.compact
    end

    # The largest places of the commune the storm floods and nobody drew.
    def to_ask
      return [] if seen.empty?

      around = ((drawn / 255.0).gaussblur(5) > 0.02)
      doubtful = (depth > DEEP) & dry_land & commune & (around ^ 255)
      # Regions of neighbouring cells; the first is the dry land around.
      regions = doubtful.labelregions.cast(:uint).write_to_memory.unpack("L<*")
      wet = doubtful.cast(:uchar).write_to_memory
      cells = Hash.new { |hash, key| hash[key] = [] }
      wet.each_byte.with_index { |value, i| cells[regions[i]] << i if value.positive? }
      places = cells.values.select { |own| own.size * @hectares >= LARGE }.max_by(ASKED, &:size)
      depths = depth.cast(:float).write_to_memory
      spots = places.map { |own| own.max_by { |i| depths.unpack1("e", offset: i * 4) } }
      points = spots.map { |i| [ @land.frame.west + (((i % @land.cols) + 0.5) * Land::CELL), @land.frame.north - (((i / @land.cols) + 0.5) * Land::CELL) ] }
      Places.transform(points, @land.frame.srid, 4326).zip(places).map { |(lng, lat), own| { "lng" => lng.round(5), "lat" => lat.round(5), "ha" => (own.size * @hectares).round(1) } }
    end

    private
      def path(name) = File.join(@directory, name)
      def raster(bytes, format) = Vips::Image.new_from_memory(bytes, @land.cols, @land.rows, 1, format)
      def count(mask) = (mask.avg / 255 * @land.cols * @land.rows).round
      def share(part, whole) = whole.positive? ? (part.to_f / whole).round(3) : nil

      def depth = @depth ||= raster(File.binread(path("deepest.raw")), :float)
      def flooded = depth > WET
      def surveyed = @surveyed ||= raster(File.binread(path("ground.raw")), :float) > 0
      def drawn = @drawn ||= burn("seen", seen) & surveyed
      def commune = @commune ||= burn("commune", @outline)

      # Neither open water nor canals.
      def dry_land
        @dry_land ||= begin
          cover = raster(File.binread(path("cover.raw")), :uchar)
          canal = raster(File.binread(path("canal.raw")), :uchar)
          (cover != (@settings.water_cover&.index || 255)) & (canal == 0)
        end
      end

      def burn(name, polygons)
        return Vips::Image.black(@land.cols, @land.rows) if polygons.empty?

        json = { type: "FeatureCollection", crs: { type: "name", properties: { name: "EPSG:#{@land.frame.srid}" } },
                 features: [ { type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: polygons } } ] }
        File.write(path("#{name}.geojson"), json.to_json)
        Maquette::Gdal.run("gdal_rasterize", "-q", "-burn", "255", "-ot", "Byte", "-co", "PROFILE=BASELINE", "-te", *@land.box, "-ts", @land.cols, @land.rows, path("#{name}.geojson"), path("#{name}.tif"))
        Vips::Image.new_from_file(path("#{name}.tif")).copy_memory
      end

      # For each gauge on a stream of ours: how our highest flow and our
      # volume compare with what it measured (1 = the same), and how many
      # hours later ours comes.
      def gauges
        sites = File.readlines(path("sites.txt")).map { |line| line.split.map(&:to_f) }
        computed = File.readlines(path("flows.txt")).map { |line| line.split.map(&:to_f) }.transpose
        @weather.flows.zip(sites, computed).filter_map do |heard, (cell, area), ours|
          next if ours.nil? || cell.negative? || !area.positive? || Math.log(area / heard.gauge.catchment).abs > SAME_LAND || fed_by_itself?(cell.to_i, area)

          # An hour's mean ends when the hour does.
          pairs = heard.storm.drop(1).zip(ours).select { |measured, own| measured && own }
          measured, own = pairs.transpose
          next if pairs.size < @weather.hours / 2 || measured.max < 0.5

          { "name" => spoken(heard.gauge.name), "river" => heard.gauge.river, "km2" => heard.gauge.catchment.round, "peak" => (own.max / measured.max).round(2), "volume" => (own.sum / measured.sum).round(2),
            "late" => own.index(own.max) - measured.index(measured.max), "whole" => heard.storm.all? }
        end
      end

      def fed_by_itself?(cell, area)
        @entries ||= File.readlines(path("entries.txt")).map { |line| line.split.then { |at, km2| [ at.to_i, km2.to_f ] } }
        @entries.any? { |at, km2| km2 > area / 2 && Math.hypot((at % @land.cols) - (cell % @land.cols), (at / @land.cols) - (cell / @land.cols)) * Land::CELL < ITSELF }
      end

      # Some stations are written in capitals.
      def spoken(name) = name == name.upcase ? name.downcase.gsub(/\p{L}+/, &:capitalize) : name
  end
end

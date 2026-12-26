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
    # The small valleys of a commune: what this many km² drain to.
    VALLEYS = 0.5..30.0

    def initialize(land, weather, settings, storm, outline, directory, ponds: nil)
      @land = land
      @weather = weather
      @settings = settings
      @storm = storm
      @outline = outline
      @directory = directory
      @ponds = ponds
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

    # The part of it on some cells: where the works let the water in.
    def most_in(cells) = (count(flooded & dry_land & commune & cells) * @hectares).round(1)

    # How high the water stood (m, a mean) along the bottom of the commune's
    # small valleys: what two scenarios are compared by, away from the rivers
    # that come from elsewhere.
    def valley_depth
      drains = raster(File.binread(path("upstream.raw")), :float)
      bottoms = (drains >= VALLEYS.begin) & (drains <= VALLEYS.end) & dry_land & commune & surveyed
      cells = count(bottoms)
      cells.positive? ? ((depth * (bottoms / 255.0)).avg * @land.cols * @land.rows / cells).round(4) : nil
    end

    # Hectares of its streets and houses the water reached; nil where the
    # region does not say which land those are.
    def built_ha
      built = @settings.built_covers.compact.map { |cover| raster(File.binread(path("cover.raw")), :uchar) == cover.index }
      (count(flooded & commune & built.reduce(:|)) * @hectares).round(2) if built.any?
    end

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

    # Our highest flow (m³/s) at each gauge the check keeps, at any hour (a
    # gauge may have been silent just then), to set two scenarios side
    # by side. Beside `peak`, it would tell the measured value: it stays on
    # the server.
    def highest_flows = compared.map { |heard, _measured, _own, ours| { "name" => name_of(heard), "river" => heard.gauge.river, "km2" => heard.gauge.catchment.round, "flow" => ours.max.round(3) } }

    private
      def path(name) = File.join(@directory, name)
      def raster(bytes, format) = Vips::Image.new_from_memory(bytes, @land.cols, @land.rows, 1, format)
      def count(mask) = (mask.avg / 255 * @land.cols * @land.rows).round
      def share(part, whole) = whole.positive? ? (part.to_f / whole).round(3) : nil

      def depth = @depth ||= raster(File.binread(path("deepest.raw")), :float)
      def flooded = depth > WET
      def surveyed = @surveyed ||= raster(File.binread(path("ground.raw")), :float) > 0
      def drawn = @drawn ||= @land.mask("seen", seen) & surveyed
      def commune = @commune ||= @land.mask("commune", @outline)

      # Neither open water nor canals, nor the ponds of the works.
      def dry_land
        @dry_land ||= begin
          cover = raster(File.binread(path("cover.raw")), :uchar)
          canal = raster(File.binread(path("canal.raw")), :uchar)
          dry = (cover != (@settings.water_cover&.index || 255)) & (canal == 0)
          @ponds ? dry & (@ponds ^ 255) : dry
        end
      end

      # For each gauge on a stream of ours: how our highest flow and our
      # volume compare with what it measured (1 = the same), and how many
      # hours later ours comes.
      def gauges
        compared.map do |heard, measured, own|
          { "name" => name_of(heard), "river" => heard.gauge.river, "km2" => heard.gauge.catchment.round, "peak" => (own.max / measured.max).round(2), "volume" => (own.sum / measured.sum).round(2),
            "late" => own.index(own.max) - measured.index(measured.max), "whole" => heard.storm.all? }
        end
      end

      # The gauges that tell something, with the hours both have, and all of ours.
      def compared
        @compared ||= begin
          sites = File.readlines(path("sites.txt")).map { |line| line.split.map(&:to_f) }
          computed = File.readlines(path("flows.txt")).map { |line| line.split.map(&:to_f) }.transpose
          @weather.flows.zip(sites, computed).filter_map do |heard, (cell, area), ours|
            next if ours.nil? || cell.negative? || !area.positive? || Math.log(area / heard.gauge.catchment).abs > SAME_LAND || fed_by_itself?(cell.to_i, area)

            # An hour's mean ends when the hour does.
            measured, own = heard.storm.drop(1).zip(ours).select { |theirs, mine| theirs && mine }.transpose
            [ heard, measured, own, ours ] if measured && measured.size >= @weather.hours / 2 && measured.max >= 0.5
          end
        end
      end

      def fed_by_itself?(cell, area)
        @entries ||= File.readlines(path("entries.txt")).map { |line| line.split.then { |at, km2| [ at.to_i, km2.to_f ] } }
        @entries.any? { |at, km2| km2 > area / 2 && Math.hypot((at % @land.cols) - (cell % @land.cols), (at / @land.cols) - (cell / @land.cols)) * Land::CELL < ITSELF }
      end

      # Some stations are written in capitals.
      def name_of(heard) = heard.gauge.name.then { |name| name == name.upcase ? name.downcase.gsub(/\p{L}+/, &:capitalize) : name }
  end
end

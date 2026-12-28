module Flood
  # Replays a past storm on a commune's own land, as its detailed model
  # surveyed it: the rain the region's gauges measured falls on each cell of
  # 10 m, the soil drinks what it can, the rest runs down the slopes and the
  # streams (native/flood). What the streams bring from outside is what the
  # river gauges measured. The result is then compared with the river gauges
  # and with the floods the region drew (Check).
  #
  #   land     the survey, the streams, what covers the ground
  #   weather  the rain and the rivers of those days
  #   water    the storm itself, hour by hour: an hour of work, about
  #   valleys  for a plan: the small valleys where to start, each replayed alone (Pilots)
  #   sheets   the water as the map shows it
  #
  # Scenario « as_is »: the land as it was. The others: the same rain on the
  # same land with what each plants (Works, Plan).
  class Build
    class Failure < StandardError; end

    # Raised when the water would run otherwise on the same land: two scenarios are
    # only compared when the same version worked both out (Status).
    VERSION = 2
    STEPS = { "land" => 0..5, "weather" => 5..8, "water" => 8..88, "valleys" => 88..94, "sheets" => 94..99 }.freeze
    # The storm's grids, its hours of water twice.
    BYTES_PER_CELL = 700

    def initialize(record, logger: Rails.logger)
      @record = record
      @territory = record.territory
      @settings = Settings.for(@territory.region) or raise Failure, "no storm in this region"
      @storm = @settings.storms[record.storm] or raise Failure, "no storm « #{record.storm} »"
      @model = @territory.model
      @planted = record.scenario != "as_is"
      @values = @settings.works(record.scenario)
      raise Failure, "no works « #{record.scenario} » in this region" if @planted && !@values
      raise Failure, "the detailed model comes first" unless @model&.built? && @model.terrain.attached?

      @logger = logger
    end

    def call
      @record.update!(status: "running", progress: 0, step: "land", error: nil, started_at: Time.current)
      in_workspace do
        @land = Land.new(@model, @settings, @directory)
        room!
        write_land
        write_weather
        plant if @planted
        run_storm
        replay_valleys
        store
      end
      @record
    end

    private
      # Always the same folder: what a build that was killed left there goes
      # when the next one starts (they run one at a time).
      def in_workspace
        @directory = AerialViews::Import.work_root.join("storm-#{Rails.env.test? ? Process.pid : "build"}").to_s
        FileUtils.rm_rf(@directory)
        FileUtils.mkdir_p(@directory)
        yield
      ensure
        FileUtils.rm_rf(@directory) if @directory
      end

      def room!
        room = Open3.capture2("df", "-Pk", @directory).first.lines.last.split[3].to_i * 1024
        needed = @land.cols * @land.rows * BYTES_PER_CELL
        raise "#{needed / 1.megabyte} MB needed, #{room / 1.megabyte} MB left on the disk" if room < needed
      end

      def step(name) = @record.advance!(name, STEPS.fetch(name).begin)

      def advance(name, share)
        range = STEPS.fetch(name)
        @record.advance!(name, range.begin + ((range.end - range.begin) * share).floor)
      end

      def engine = @engine ||= Engine.new(@directory)

      def write_land
        step("land")
        @land.write
        free = @settings.free_share(@record.storm)
        File.write(File.join(@directory, "classes.txt"), @settings.covers.map { |cover| "#{cover.index} #{cover.rate} #{cover.storage * free} #{cover.roughness} #{cover.deep}\n" }.join)
      end

      def write_weather
        step("weather")
        @weather = Weather.new(@settings, @record.storm, @land, @directory)
        @sheets = Sheets.new(@land, @directory)
        @weather.write
        parameters = { **@land.parameters, **@sheets.parameters, hours: @weather.hours, threads: Engine::THREADS, water_class: @settings.water_cover&.index || -1,
                       percolation_mm_h: @settings.percolation, stream_roughness: @settings.stream_roughness, hold_free: @settings.free_works(@record.storm), **@settings.thin_water }
        File.write(File.join(@directory, "params.txt"), parameters.map { |name, value| "#{name} #{value}\n" }.join)
        engine.run("channels")
        @weather.write_inflows
      end

      # The works the scenario adds to the land.
      def plant
        @works = (@values["maps"] ? Plan : Works).new(@land, @settings, @values, @directory, free: @settings.free_share(@record.storm), doors: (Doors.new(@land, @sheets, @directory, highest) if highest))
        if (values = @values["pilots"]) && !@values["around"]
          @pilots = Pilots.new(@land, @settings, values, @directory, storm: @record.storm)
          @pilots.find(engine, @land.mask("commune", outline))
        end
        @made = @works.lay(engine, outline)
      end

      def plan? = @works.is_a?(Plan)

      def run_storm
        step("water")
        engine.run("storm") do |said|
          @balance = said
          advance("water", said.fetch("hour").fdiv(@weather.hours))
        end
        # Every drop is counted: more than one in a thousand astray is a fault of ours.
        off = @balance.fetch("off").abs / [ @balance.fetch("rain") + @balance.fetch("inflow"), 1e-9 ].max
        raise "#{(off * 100).round(2)} % of the water went astray" if off > 0.001
      end

      # What the plan changes in each small valley, its own water only.
      def replay_valleys
        return unless @pilots

        step("valleys")
        @pilots.replay { |share| advance("valleys", share) }
      end

      def store
        step("sheets")
        @sheets.write
        engine.run("sheets")
        check = Check.new(@land, @weather, @settings, @storm, outline, @directory, ponds: @works&.ponds)
        pack = Maquette::Pack.new(File.join(@directory, "storm.pack"))
        @sheets.each(@weather.hours) { |name, bytes| pack.add("sheet/#{name}", bytes) }
        pack.add("sheet/seen", ActiveSupport::Gzip.compress(seen_json(check.seen))) unless @planted
        @works&.each_tile { |tile, bytes| pack.add("plants/#{tile}", bytes) }
        pack.add("sheet/plan", ActiveSupport::Gzip.compress(@works.drawing(@pilots))) if plan?
        change = compare
        pack.add("sheet/change", ActiveSupport::Gzip.compress(change.bytes)) if change
        pack.close
        File.open(pack.path, "rb") { |file| @record.pack.attach(io: file, filename: "storm.pack", content_type: "application/octet-stream", identify: false) }
        @record.update!(status: "ready", progress: 100, step: nil, error: nil, built_at: Time.current, tile_index: pack.index, metadata: {
          "from" => @weather.from.iso8601, "hours" => @weather.hours, "place" => @sheets.place, "flooded_ha" => check.flooded_ha(@weather.hours), "most" => check.most_ha,
          "surveyed_share" => check.surveyed_share, "balance" => @balance, "highest_flows" => check.highest_flows, "valley_depth" => check.valley_depth, "built_ha" => check.built_ha, "bytes" => pack.size, "attribution" => @settings.attribution, "version" => VERSION, "against" => (as_is.built_at.to_i if change),
          # What was seen and measured then happened without the works.
          **(@planted ? { "works" => { **@made, "welcome_ha" => (check.most_in(@works.welcome) if plan?) }.compact, "change" => change&.figures, "pilots" => @pilots&.figures(change, @works) }.compact : { "check" => check.as_json, "to_ask" => check.to_ask })
        })
      end

      # The scenario's water set over the storm's own, where that one is there.
      def compare
        @works.change(@sheets, highest).tap { |change| change.run(engine) } if @planted && highest
      end

      def as_is = @as_is ||= @territory.storms.find_by(storm: @record.storm, scenario: "as_is")

      # The highest water of the storm on the land as it was; nil where it is
      # not worked out, or by an older version, or on another grid (a survey made since).
      def highest
        return @highest if defined?(@highest)

        sheet = as_is.sheet("top") if as_is&.metadata&.dig("version") == VERSION
        bytes = ActiveSupport::Gzip.decompress(sheet) if sheet
        @highest = (bytes if bytes&.bytesize == @sheets.pixels * Sheets::PIXEL)
      end

      # The commune's limit in the survey's metres.
      def outline
        text = Territory.connection.select_value(Territory.sanitize_sql([ "SELECT ST_AsGeoJSON(ST_Transform(boundary, ?), 1) FROM territories WHERE id = ?", @land.frame.srid, @territory.id ]))
        JSON.parse(text).fetch("coordinates")
      end

      def seen_json(polygons)
        places = Places.transform(polygons.flatten(2), @land.frame.srid, 4326).map { |lng, lat| [ lng.round(6), lat.round(6) ] }.each
        { type: "MultiPolygon", coordinates: polygons.map { |rings| rings.map { |ring| ring.map { places.next } } } }.to_json
      end
  end
end

module Flood
  # The storm as it was measured, written for the programs: the rain of each
  # gauge, what the streams brought from outside, and the gauges the result
  # is compared with. Measured values stay here (Providers::RiverGauges).
  class Weather
    class TooFew < StandardError; end

    # How far around the commune gauges are listened to (metres).
    REACH = 18_000
    # Land upstream of a gauge that tells what a stream entering here brings (km²).
    TELLING = (8..300)
    # A stream's usual flow is its lowest of the day before.
    BEFORE = 24
    # Longer gaps (hours) are not drawn over.
    GAP = 3

    Heard = Data.define(:gauge, :x, :y, :storm) do
      def complete? = storm.all?
    end

    attr_reader :from, :hours

    def initialize(settings, key, land, directory)
      @settings = settings
      @storm = settings.storm(key)
      @from = Time.iso8601(@storm.fetch("from"))
      @hours = @storm.fetch("hours")
      @land = land
      @directory = directory
    end

    # Before the streams are laid (channels.c looks for each gauge's stream).
    def write
      write_rain
      File.write(path("gauges.txt"), flows.map { |heard| "#{heard.x} #{heard.y} #{heard.gauge.catchment}\n" }.join)
    end

    # What enters by each stream, once channels.c has found where: what the
    # nearest gauge measured above its usual flow, for the land it drains.
    def write_inflows
      telling = flows.select { |heard| heard.complete? && TELLING.cover?(heard.gauge.catchment) }
      raise TooFew, "no river gauge near enough" if telling.empty?

      entries = File.readlines(path("entries.txt")).map { |line| line.split.then { |cell, area| [ cell.to_i, area.to_f ] } }
      File.open(path("inflows.txt"), "w") do |file|
        file.puts [ entries.size, telling.size, @hours + 1 ].join(" ")
        entries.each do |cell, area|
          x = @land.frame.west + ((cell % @land.cols) * Land::CELL)
          y = @land.frame.north - ((cell / @land.cols) * Land::CELL)
          nearest = telling.each_index.min_by { |k| Math.hypot(telling[k].x - x, telling[k].y - y) }
          file.puts [ cell, area, nearest ].join(" ")
        end
        telling.each { |heard| file.puts on_the_hour(heard.storm).map { |flow| (flow / heard.gauge.catchment).round(6) }.join(" ") }
      end
    end

    # The river gauges, in the order of gauges.txt; `storm`: m³/s above the
    # usual flow, the mean of each hour from its beginning on (as the network dates them).
    def flows
      @flows ||= place(listen("flow", from: @from - BEFORE.hours).select(&:catchment)).filter_map do |gauge, x, y|
        usual = gauge.series.first(BEFORE).compact.min
        next unless usual

        Heard.new(gauge:, x:, y:, storm: bridge(gauge.series.drop(BEFORE)).map { |flow| [ flow - usual, 0 ].max if flow })
      end
    end

    private
      def path(name) = File.join(@directory, name)

      def write_rain
        gauges = place(listen("rain", from: @from).select { |gauge| gauge.series.first(@hours).count(&:nil?) <= GAP })
        raise TooFew, "no rain gauge near enough" if gauges.empty?

        mean = Array.new(@hours) { |hour| gauges.filter_map { |gauge, _, _| gauge.series[hour] }.then { |heard| heard.sum / [ heard.size, 1 ].max } }
        File.open(path("rain.txt"), "w") do |file|
          file.puts "#{gauges.size} #{@hours}"
          gauges.each do |gauge, x, y|
            file.puts [ x - @land.frame.west, @land.frame.north - y, *mean.each_index.map { |hour| (gauge.series[hour] || mean[hour]).round(2) } ].join(" ")
          end
        end
      end

      def listen(kind, from:)
        @gauges ||= Providers::RiverGauges.new(@settings.gauges)
        @gauges.measured(kind, degrees_box, from:, to: @from + @hours.hours)
      end

      def degrees_box
        west, south, east, north = @land.box
        corners = [ [ west, south ], [ west, north ], [ east, south ], [ east, north ] ].map { |x, y| [ x + (x == west ? -REACH : REACH), y + (y == south ? -REACH : REACH) ] }
        points = Places.transform(corners, @land.frame.srid, 4326)
        [ points.map(&:first).min, points.map(&:last).min, points.map(&:first).max, points.map(&:last).max ].map { |degrees| degrees.round(4) }
      end

      # Each gauge with its place in the land's own metres.
      def place(gauges)
        return [] if gauges.empty?

        gauges.zip(Places.transform(gauges.map { |gauge| [ gauge.lng, gauge.lat ] }, 4326, @land.frame.srid)).map { |gauge, (x, y)| [ gauge, x.round, y.round ] }
      end

      # The flow as an hour strikes: between the means of the two around it.
      def on_the_hour(means) = [ means.first, *means ].each_cons(2).map { |before, after| (before + after) / 2.0 }

      # Short silences are drawn straight from the value before to the one after.
      def bridge(series)
        series.each_with_index.map do |value, hour|
          next value if value

          before = hour.downto([ hour - GAP, 0 ].max).find { |k| series[k] }
          after = (hour..hour + GAP).find { |k| series[k] }
          next unless before && after && after - before <= GAP + 1

          series[before] + ((series[after] - series[before]) * (hour - before).fdiv(after - before))
        end
      end
  end
end

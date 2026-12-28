# The rain and river gauges of a region, hour by hour (Wallonia's hydrometry
# network today, a KISTERS KiWIS service), read to replay a past storm
# (Flood::Build).
#
# Region setting `gauges`: `url`, `rain` and `flow` (the name of the hourly
# series of each kind), `attribution`.
#
# Licence of the Walloon network: its data may be copied and used with their
# source, but not handed to others nor published without the SPW's written
# agreement. A measured series therefore never leaves the server: pages and
# the MCP get what was computed from it, and shares of it, never its values.
module Providers
  class RiverGauges
    class Unavailable < StandardError; end

    # `catchment`: the land upstream, km² (nil for a rain gauge).
    Gauge = Data.define(:id, :name, :lat, :lng, :river, :catchment, :series)

    TIMEOUT = 60
    ATTEMPTS = 3

    def initialize(settings, sleeper: ->(seconds) { sleep(seconds) })
      @url = settings.fetch("url")
      @names = settings.slice("rain", "flow")
      @sleeper = sleeper
      GeoHttp.ensure_allowed!(@url)
    end

    # The gauges of a kind ("rain" or "flow") in a WGS84 box [w, s, e, n] that
    # measured something from one time to the other. `series`: one value an
    # hour from `from` on, nil where the gauge said nothing.
    def measured(kind, box, from:, to:)
      stations = table(request: "getStationList", bbox: box.join(","), returnfields: "station_no,station_name,station_latitude,station_longitude,ca_sta",
                       ca_sta_returnfields: "CATCHMENT_SIZE,river_name").index_by { |row| row["station_no"] }
      return [] if stations.empty?

      listed = stations.keys.each_slice(40).flat_map do |numbers|
        table(request: "getTimeseriesList", station_no: numbers.join(","), ts_name: @names.fetch(kind), returnfields: "station_no,ts_id")
      end
      listed.each_slice(10).flat_map { |rows| read(rows, stations, from, to) }
    end

    private
      def read(rows, stations, from, to)
        answer = json(request: "getTimeseriesValues", ts_id: rows.pluck("ts_id").join(","), from: from.iso8601, to: to.iso8601)
        values = answer.to_h { |series| [ series["ts_id"].to_s, series["data"] ] }
        rows.filter_map do |row|
          hours = Array.new(((to - from) / 1.hour).round + 1)
          Array(values[row["ts_id"].to_s]).each do |time, value|
            hour = ((Time.zone.parse(time) - from) / 1.hour).round
            hours[hour] = value.to_f if value && hour.between?(0, hours.size - 1)
          end
          next if hours.none?

          station = stations.fetch(row["station_no"])
          Gauge.new(id: row["station_no"], name: station["station_name"], lat: station["station_latitude"].to_f, lng: station["station_longitude"].to_f,
                    river: station["river_name"].presence, catchment: station["CATCHMENT_SIZE"].to_s.tr(",", ".").to_f.then { |km2| km2 if km2.positive? }, series: hours)
        end
      end

      # KiWIS gives a table: a row of names, then the values.
      def table(**params)
        names, *rows = json(**params)
        rows.map { |row| names.zip(row).to_h }
      rescue Unavailable => e
        # Its way of saying that nothing matches.
        raise unless e.message.include?("No matches")

        []
      end

      def json(**params)
        attempt = 0
        begin
          attempt += 1
          answer = JSON.parse(GeoHttp.get(@url, timeout: TIMEOUT, breaker: false, params: { service: "kisters", type: "queryServices", datasource: 0, format: "json", **params }).body)
          raise Unavailable, answer["message"].to_s if answer.is_a?(Hash) && answer["type"] == "error"

          answer
        rescue GeoHttp::Unavailable, JSON::ParserError => e
          raise Unavailable, e.message if attempt >= ATTEMPTS

          @sleeper.call(5 * attempt)
          retry
        end
      end
  end
end

module Mcp
  module Tools
    # What the external data sources say about the map's place, in one call:
    # sun and horizon (PVGIS), nearby weather stations (IRM), the climate
    # observed over 30 years (ERA5-Land), its wind roses, and its water balance month by
    # month, the trees already there (Meta/WRI
    # canopy height), the buildings around it with their heights (measured
    # roofs where the region publishes them in 3D), the roads and tracks and the town-planning
    # rules and risks (France). Each
    # topic reuses the report the editor panel shows, without the heavy
    # drawing data (sun path points, canopy grid), and says why it is missing
    # when its source is not configured or does not answer.
    class GetSiteData < Base
      TOPICS = {
        # The place's sun, and each plant's own: hours of direct sun today and as the garden grows.
        "sun" => ->(map) { Sun::MapReport.new(map).as_json.then { |report| report["available"] ? report.merge("plants" => Sun::PlantSun.new(map).plants) : report } },
        "weather_stations" => ->(map) { WeatherStations::MapReport.new(map).as_json },
        "observed_climate" => ->(map) { ObservedClimate::MapReport.new(map).as_json },
        # The region's wind roses, what the person noted of the wind on the land,
        # the map's wind sectors and which trees a hedge shelters from them.
        "wind" => ->(map) { Wind::MapReport.new(map).as_json.then { |report| report["available"] ? report.merge("trees" => Wind::Shelter.new(map).trees) : report } },
        "water_balance" => ->(map) { WaterBalance::MapReport.new(map).as_json },
        "canopy" => ->(map) { Canopy::MapReport.new(map).as_json },
        "buildings" => ->(map) { Relief::BuildingsReport.new(map).as_json },
        # Roads and tracks: where a lorry can come in, what a hedge has to screen.
        "roads" => ->(map) { Relief::RoadsReport.new(map).as_json },
        # Network easements (gas, power lines…) stay hidden from the MCP.
        "site_rules" => ->(map) { SiteRules::MapReport.new(map, include_networks: false).as_json }
      }.freeze

      arguments(
        properties: {
          map_id: { type: "integer", minimum: 1, description: :map_id },
          topics: {
            type: "array", items: { type: "string", enum: TOPICS.keys },
            minItems: 1, uniqueItems: true, description: :topics
          }
        },
        required: %w[map_id]
      )
      hints(open_world: true)

      def perform(map_id:, topics: nil)
        map = find_map!(map_id)
        (topics || TOPICS.keys).index_with { |topic| fetch(topic, map) }
      end

      private
        def fetch(topic, map)
          data = TOPICS.fetch(topic).call(map)
          slim(topic, data.deep_stringify_keys).deep_transform_keys(&:underscore)
        rescue StandardError => e
          Rails.error.report(e, handled: true, context: { mcp_tool: "get_site_data", topic: })
          { "available" => false, "reason" => "upstream_error" }
        end

        # Drawing data is for the editor; the AI gets the figures.
        def slim(topic, data)
          case topic
          when "sun" then data.merge("paths" => Array(data["paths"]).map { _1.except("points") })
          when "canopy" then data.except("grid")
          # The rose per speed class is for drawing; the AI gets each direction's share and speed.
          when "wind" then data.merge("rose" => slim_rose(data["rose"]))
          else data
          end
        end

        def slim_rose(rose)
          return rose unless rose.is_a?(Hash)
          strip = ->(r) { r.is_a?(Hash) ? r.merge("sectors" => Array(r["sectors"]).map { _1.except("classes") }) : r }
          rose.merge("year" => strip.(rose["year"]), "seasons" => rose["seasons"].to_h.transform_values(&strip))
        end

        def summarize_result(data) = { topics: data.keys.size, available: data.count { |_, v| v["available"] } }
    end
  end
end

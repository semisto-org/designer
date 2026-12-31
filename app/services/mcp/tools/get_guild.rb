module Mcp
  module Tools
    # The plants that grow together around a point or a plant of a map: the
    # layers they hold, the ones still missing with the species of the
    # catalogue that could hold them here, and how bare the soil stays. An AI
    # reads it before it proposes a companion, instead of making up a role.
    class GetGuild < Base
      arguments(
        properties: {
          map_id: { type: "integer", minimum: 1, description: :map_id },
          feature_id: { type: "integer", minimum: 1, description: :feature_id },
          lng: { type: "number", minimum: -180, maximum: 180, description: :lng },
          lat: { type: "number", minimum: -90, maximum: 90, description: :lat }
        },
        required: %w[map_id]
      )
      hints

      def perform(map_id:, feature_id: nil, lng: nil, lat: nil)
        map = find_map!(map_id)
        if feature_id
          at = map.features.active.where(kind: %w[plant patch]).where(id: feature_id).pick(Arel.sql("ST_X(ST_PointOnSurface(geometry)), ST_Y(ST_PointOnSurface(geometry))"))
          raise ToolError, t("tools.get_guild.not_a_plant", id: feature_id) unless at
          lng, lat = at
        end
        raise ToolError, t("tools.get_guild.missing_target") unless lng && lat

        guild = Guild.new(map, lng:, lat:, user:)
        raise ToolError, t("tools.get_guild.nothing_here", reach: Guild::REACH_M / 2) if guild.empty?
        guild.as_json.merge(note: t("tools.get_guild.note"))
      end

      private
        def summarize_result(data) = { plants: data[:plants].size + data[:patches].size, missing: data[:missing].pluck(:role) }
    end
  end
end

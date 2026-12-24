module Mcp
  module Tools
    # Base of the MCP tools. A tool declares its JSON Schema (strict: no
    # extra properties) with Symbol descriptions; titles and descriptions
    # come from config/locales/mcp.fr.yml, so the tools/list answer and the
    # public documentation (/docs/mcp) always say the same thing.
    #
    # Every call is written to the AI journal (AiAction): the tool, a
    # summary of its arguments, counts of what it returned, the client.
    class Base < MCP::Tool
      HINT_DEFAULTS = { read_only: true, destructive: false, idempotent: true, open_world: false }.freeze

      class << self
        # :read (any connection), :propose (drafts scope, editor, owner's
        # plan), :withdraw (drafts scope, editor) or :write (drafts scope,
        # owner's plan, map not read-only; the tool checks the role).
        def requirement(value = nil)
          value ? @requirement = value : (@requirement || :read)
        end

        def arguments(schema)
          @arguments_schema = schema
        end

        def arguments_schema
          @arguments_schema || { properties: {} }
        end

        def hints(**values)
          @hints = HINT_DEFAULTS.merge(values)
        end

        def description_value = I18n.t("mcp.tools.#{name_value}.description")
        def title_value = I18n.t("mcp.tools.#{name_value}.title")

        def annotations_value
          h = @hints || HINT_DEFAULTS
          MCP::Tool::Annotations.new(
            title: title_value, read_only_hint: h[:read_only], destructive_hint: h[:destructive],
            idempotent_hint: h[:idempotent], open_world_hint: h[:open_world]
          )
        end

        def input_schema_value
          @input_schemas ||= {}
          @input_schemas[I18n.locale] ||= MCP::Tool::InputSchema.new(localized_schema)
        end

        def localized_schema
          localize({ type: "object", additionalProperties: false }.merge(arguments_schema))
        end

        def call(server_context: nil, **arguments)
          new(server_context).run(arguments)
        end

        private
          def localize(node)
            case node
            when Hash then node.to_h { |k, v| [ k, k == :description && v.is_a?(Symbol) ? describe(v) : localize(v) ] }
            when Array then node.map { |v| localize(v) }
            else node
            end
          end

          def describe(key)
            I18n.t("mcp.tools.#{name_value}.params.#{key}", default: :"mcp.params.#{key}")
          end
      end

      attr_reader :principal, :origin

      def initialize(server_context)
        @principal = server_context[:principal]
        @origin = server_context[:origin]
      end

      def run(arguments)
        data = perform(**arguments)
        log!("ok", arguments, data)
        MCP::Tool::Response.new(content_for(data), structured_content: data)
      rescue ToolError => e
        log!("error", arguments, nil, e.message)
        MCP::Tool::Response.new([ { type: "text", text: e.message } ], error: true)
      rescue StandardError => e
        log!("error", arguments, nil, "internal_error")
        raise e
      end

      private
        def user = principal.user
        def t(key, **options) = I18n.t("mcp.#{key}", **options)
        def map_url(map) = "#{origin}/maps/#{map.id}"

        # The map, when the user has a role on it (owner, editor, viewer).
        def find_map!(id)
          map = Map.active.includes(:region).find_by(id:)
          role = map&.role_for(user)
          raise ToolError, t("errors.map_not_found", id:) unless role
          @map = map
          @role = role
          map
        end

        def editor? = %w[owner editor].include?(@role)

        # Sensitive layers (networks) are hidden unless an editor asks.
        def networks_visible?(requested)
          requested && sees_networks?
        end

        # Editors read the networks; a team's colleague never does: they do
        # not leave Terranova for a model's provider.
        def sees_networks? = editor? && !principal.agent?

        def require_drafts_scope!
          raise ToolError, t("errors.scope_drafts") unless principal.drafts?
        end

        def require_editor!
          raise ToolError, t("errors.editor_only") unless editor?
        end

        # What keeps this connection from writing tasks and documents on the
        # map: the scope, the owner's plan (as for drafts), the map being
        # read-only by plan and, unless the tool checks it itself, the role.
        def write_blockers(map, role: true)
          blockers = []
          blockers << "scope" unless principal.drafts?
          blockers << "role_write" if role && !editor?
          blockers << "plan_write" unless Entitlements.for_map(map).ai_drafts?
          blockers << "read_only" if map.read_only_by_plan?
          blockers
        end

        def require_write!(map, role: true)
          blocker = write_blockers(map, role:).first
          raise ToolError, t("errors.write_blocked.#{blocker}") if blocker
        end

        def require_ai_drafts_plan!(map)
          raise ToolError, t("errors.plan_drafts") unless Entitlements.for_map(map).ai_drafts?
        end

        # pending_update: the change an AI proposed and nobody reviewed yet
        # (a FeatureUpdateDraft), false when the caller knows there is none.
        # `zone`: the element's permaculture zone (PermacultureZones::Lookup), when the map has zones.
        def feature_json(feature, geometry: true, pending_update: nil, zone: nil)
          pending_update = feature.update_drafts.pending.first if pending_update.nil?
          {
            type: "Feature",
            id: feature.id,
            geometry: geometry ? Geo.encode(feature.geometry) : nil,
            properties: feature.properties.except(*MapFeature.column_names, "strokes", "contour_line").merge(
              # Traced with « Suivre la courbe »: the altitude it was laid at (the raw line itself is for the eye).
              "contour_level_m" => feature.properties["contour_line"].then { |line| line["level_m"] if line.is_a?(Hash) },
              "ink" => ink_summary(feature),
              "layer" => feature.layer, "kind" => feature.kind, "name" => feature.name, "notes" => feature.notes,
              "status" => feature.status, "source" => feature.source, "rationale" => feature.rationale,
              "tags" => feature.tags.presence, "updated_at" => feature.updated_at&.iso8601,
              "variant_id" => feature.variant_id,
              "permaculture_zone" => zone,
              # A support plant, from its sheet or its palette role: hatched on the map.
              "support" => (true if feature.plant? && feature.support_plant?(palette_role(feature))),
              # A pollard or a coppice plays a lower strata than its species on the map.
              "trained_strata" => trained_strata(feature),
              # A tree at the neighbour's (MapFeature::Neighbour): it shades, it is not counted.
              "neighbour" => (true if neighbour_feature?(feature))
            ).compact,
            pending_update: pending_update ? pending_update_json(pending_update, feature) : nil
          }.compact
        end

        # A pen sketch's strokes without the pen's pressure at each point
        # (map/ink): the tool and the width on the ground, one per line.
        def ink_summary(feature)
          strokes = feature.properties["strokes"]
          return nil unless feature.kind == "sketch" && strokes.is_a?(Array)
          strokes.map { |s| { "brush" => s["b"], "width_m" => s["w"], "outline" => (true if s["o"]) }.compact }
        end

        # Whether a plant or an existing tree stands at the neighbour's, read once per map.
        def neighbour_feature?(feature)
          return false unless MapFeature::Neighbour::KINDS.include?(feature.kind)
          @neighbour_ids ||= {}
          ids = @neighbour_ids[feature.map_id] ||= MapFeature.where(map_id: feature.map_id, kind: MapFeature::Neighbour::KINDS)
                                                             .where(MapFeature::Neighbour::SQL).pluck(:id).to_set
          ids.include?(feature.id)
        end

        # The palette role of a plant's species or cultivar, read once per map.
        def palette_role(feature)
          @palette_roles ||= {}
          roles = @palette_roles[feature.map_id] ||= PaletteItem.active.where(map_id: feature.map_id)
            .pluck(:species_id, :variety_id, :role).to_h { |species, variety, role| [ [ species, variety ], role ] }
          roles[[ feature.plant_species_id, feature.plant_variety_id ]] || roles[[ feature.plant_species_id, nil ]]
        end

        # The strata a pollard or a coppice shows on the map, when its training
        # lowers its species' (palette line first); nil otherwise.
        def trained_strata(feature)
          return nil unless feature.plant? && feature.plant_training && feature.plant_species_id
          @palette_strata ||= {}
          lines = @palette_strata[feature.map_id] ||= PaletteItem.active.where(map_id: feature.map_id)
            .pluck(:species_id, :variety_id, :strata).to_h { |species, variety, strata| [ [ species, variety ], strata.presence ] }
          strata = lines[[ feature.plant_species_id, feature.plant_variety_id ]] || lines[[ feature.plant_species_id, nil ]] ||
                   ((@species_strata ||= {})[feature.plant_species_id] ||= PlantSpecies.find_by(id: feature.plant_species_id)&.default_strata)
          trained = feature.trained_strata(strata)
          trained unless trained == strata
        end

        def pending_update_json(draft, feature)
          {
            id: draft.id, batch: draft.batch, summary: draft.summary, rationale: draft.rationale,
            proposed_at: draft.created_at.iso8601, deletion: draft.deletion? || nil, changes: draft.diff(feature)
          }.compact
        end

        # What the client reads: the data as JSON text. A tool that returns an
        # image adds it here (override).
        def content_for(data) = [ { type: "text", text: JSON.generate(data) } ]

        # What goes in the journal: override for large or sensitive arguments.
        def summarize_arguments(arguments)
          arguments.transform_values { |v| v.is_a?(String) ? v.first(200) : v }
        end

        # Counts of what the call returned: override per tool.
        def summarize_result(_data) = {}

        def log!(status, arguments, data, error = nil)
          AiAction.create!(
            user:, map: @map, tool: self.class.name_value, status:,
            arguments: summarize_arguments(arguments),
            result: data ? summarize_result(data) : {},
            error_message: error&.first(500),
            client_name: principal.client_name&.first(100), credential_type: principal.credential_type
          )
        rescue StandardError => e
          Rails.error.report(e, handled: true, context: { mcp_tool: self.class.name_value })
        end
    end
  end
end

module Mcp
  module Tools
    # A territory whole: the commune's boundary, the region's layers that can
    # be read there, the team's maps inside it, its dossier (people met,
    # sources, expectations, sub-basins, markers, leads, requests, drafts and
    # pending changes included), what waits for each actor's confirmation
    # and what to go and see on site, in the order of the field tour
    # (TerritoryConfirmations, `tour_url` opens it on a phone), the research
    # grid of its region and the rules of the « carnet du territoire ».
    class GetTerritory < Base
      include TerritoryAccess

      arguments(
        properties: { territory_id: { type: "integer", minimum: 1, description: :territory_id } },
        required: %w[territory_id]
      )
      hints(read_only: true, idempotent: true)

      def perform(territory_id:)
        territory = find_territory!(territory_id)
        items = territory.items.not_rejected.with_attached_file.includes(:pending_update).order(:kind, :created_at).to_a
        {
          id: territory.id, name: territory.name, team: territory.organization.name,
          area_km2: (territory.area_m2 / 1_000_000).round(2), bbox: territory.bbox,
          center: [ territory.center.x, territory.center.y ],
          boundary: Geo.encode(territory.boundary), boundary_source: territory.boundary_source,
          region: territory.region&.name, archived: territory.archived?, editable: territory.editable_by?(user),
          layers: territory.readable_layers.map { |layer| { key: layer.key, name: layer.name, group: layer.group_name, category: layer.category } },
          team_maps: territory.team_maps.map { |map| { id: map.id, name: map.name, area_m2: map.area_m2&.round, url: map_url(map) } },
          dossier: TerritoryItem::KINDS.index_with { |kind| items.select { |item| item.kind == kind }.map { |item| item_json(item) } },
          notebook: territory.notebook,
          summary: summary_json(TerritoryNotebook.new(territory)),
          to_confirm: TerritoryConfirmations.new(territory).as_mcp,
          relief: Relief::TerritoryRelief.new(territory).state,
          research_grid: territory.research_grid,
          values: {
            proof: TerritoryItem::PROOFS, marker_kind: TerritoryItem::MARKER_KINDS, source_kind: TerritoryItem::SOURCE_KINDS,
            rights: TerritoryItem::RIGHTS, rank: TerritoryItem::RANKS, theme: TerritoryItem::THEMES, land: TerritoryItem::LANDS,
            farmer_answer: TerritoryItem::FARMER_ANSWERS, decision: TerritoryItem::DECISIONS,
            request_kind: TerritoryItem::REQUEST_KINDS, request_state: TerritoryItem::REQUEST_STATES,
            verification: TerritoryItem::VERIFICATIONS, priority: TerritoryItem::PRIORITIES, work_kind: TerritoryItem::WORK_KINDS
          },
          properties_by_kind: TerritoryItem::SCHEMA.transform_values { |schema| schema_keys(schema) },
          rules: t("notes.territory_rules"),
          url: territory_url(territory),
          # The commune in relief among its neighbours, to show in a meeting.
          model_url: "#{territory_url(territory)}?view=model",
          # Its detailed model at 1 m (« Construire la maquette détaillée »), nil where the region has no survey for it.
          detailed_model: Maquette::Status.new(territory).as_json&.except(:tiles, :level),
          # Past storms replayed on its land (design guide « territory »): nothing measured is in
          # there, only what was worked out and how close it comes; `to_ask`: where to go and ask.
          # `planted`, `regenerated`, `neighbours`: the same rain on other landscapes. The last two
          # are a team's plan for the land: what goes where and why, what it feeds, places to go and see.
          storms: storms_json(territory).presence,
          notebook_urls: { working: "#{territory_url(territory)}/notebook", public: "#{territory_url(territory)}/notebook?version=public" },
          confirmations_url: "#{territory_url(territory)}/confirmations",
          tour_url: "#{territory_url(territory)}/confirmations?view=tour",
          works: works_json(territory)
        }
      end

      private
        def storms_json(territory)
          Flood::Status.new(territory).as_mcp.map do |storm|
            storm.to_h do |key, value|
              plan = value.is_a?(Hash) && value.dig(:works, "visits")
              address = "#{territory_url(territory)}?view=model"
              links = { plan_url: "#{address}&plan=#{key}", story_url: "#{address}&plan=#{key}&page=1", change_url: ("#{address}&storm=#{storm[:storm]}&landscape=#{key}&water=change" if value[:change]) }.compact if plan
              # Each small valley where to start, open on the map.
              pilots = value[:pilots].merge("valleys" => value[:pilots]["valleys"].map { |valley| { **valley, "url" => "#{address}&plan=#{key}&valley=#{valley["valley"]}" } }) if plan && value[:pilots]
              [ key, plan ? { **value, **links, pilots: }.compact : value ]
            end
          end
        end

        # What the notebook opens on (TerritoryNotebook#summary), in the
        # MCP's words: counts from the dossier, and the sub-basins where to
        # act first with how their priority was set.
        def summary_json(notebook)
          data = notebook.summary
          {
            area_km2: data[:areaKm2], basins: data[:basins],
            damage: data[:damage].transform_keys(&:to_s), expectations: data[:expectations].transform_keys(&:to_s),
            actors: data[:actors], sources: data[:sources],
            leads: { "count" => data[:leads][:count], "by_rank" => data[:leads][:byRank] },
            act_first: data[:priorities].map do |basin|
              { basin_id: basin[:id], title: basin[:title], priority: basin[:level], set_by_team: basin[:set], reason: basin[:reason],
                damage: basin[:damage], events: basin[:events].map { |event| event.transform_keys { |key| key.to_s.underscore } }, leads: basin[:leads] }
            end,
            basin_priorities: data[:basinPriorities],
            first_steps: data[:firstSteps].map { |step| step.transform_keys { |key| key.to_s.underscore } },
            next_step_budget: data[:budget],
            progress: data[:progress]&.transform_keys { |key| key.to_s.underscore }
          }
        end

        # The « plan des ouvrages » (TerritoryWorksPlan): the kept leads in
        # the order of the plan, with their number, status and quantities
        # (measured on the outline when not given), and the printable pages.
        def works_json(territory)
          plan = TerritoryWorksPlan.new(territory).as_inertia
          url = "#{territory_url(territory)}/works"
          {
            plan_url: url, sheets_url: "#{url}/sheets", public_plan_url: "#{url}?version=public",
            totals: plan[:totals].transform_keys { |key| key.to_s.underscore },
            items: plan[:works].map do |work|
              { number: work[:number], id: work[:id], title: work[:title], work_kind: work[:workKind], status: work[:status],
                basin_id: work.dig(:basin, :id), quantities: work[:quantities].transform_keys { |key| key.to_s.underscore }, species: work[:species] }
            end
          }
        end

        # Each kind's keys, with their type or allowed values.
        def schema_keys(schema)
          schema.transform_values do |type|
            case type
            when Hash then schema_keys(type)
            when Array then type
            else type.to_s
            end
          end
        end

        def summarize_arguments(arguments) = { territory_id: arguments[:territory_id] }
        def summarize_result(data) = { territory_id: data[:id], items: data[:dossier].values.sum(&:size) }
    end
  end
end

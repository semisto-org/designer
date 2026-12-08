module Mcp
  module Tools
    # The interventions on the land (MapIntervention): the half-days of work
    # someone started on arrival and closed on leaving, with what was done
    # on the map meanwhile and the report filed in the documents. Read only:
    # an intervention starts and ends in Terranova, on the land.
    class ListInterventions < Base
      LIMIT = 30

      arguments(
        properties: { map_id: { type: "integer", minimum: 1, description: :map_id } },
        required: %w[map_id]
      )
      hints

      def perform(map_id:)
        map = find_map!(map_id)
        interventions = map.interventions.includes(:started_by, :map_document).reorder(started_at: :desc, id: :desc).limit(LIMIT).to_a
        {
          interventions: interventions.map { intervention_json(_1) },
          under_way: interventions.any?(&:open?),
          count: map.interventions.count,
          tasks_url: "#{map_url(map)}/tasks"
        }
      end

      private
        def intervention_json(intervention)
          {
            id: intervention.id, title: intervention.title,
            started_at: intervention.started_at.iso8601, ended_at: intervention.ended_at&.iso8601,
            under_way: intervention.open?, auto_closed: intervention.auto_closed?,
            people: intervention.people.map(&:display_name), notes: intervention.notes,
            gestures: intervention.gestures.counts.transform_keys { _1.to_s.underscore },
            feature_ids: intervention.gestures.feature_ids.first(100),
            report: intervention.map_document && { document_id: intervention.map_document_id, title: intervention.map_document.title }
          }.compact
        end

        def summarize_result(data) = { interventions: data[:interventions].size }
    end
  end
end

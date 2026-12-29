module Mcp
  module Tools
    # A work set out on the land, as the person will do it on Saturday
    # (FieldDay::Staking): numbered stakes along a swale, a path or a hedge,
    # around a pond, at the corners of a shelter or one per tree, each with
    # its length of tape from two things that already stand there, its level
    # against stake 1 and how far along it is. With it, what the relief does
    # not know and when to go and look (FieldDay::Doubts), and what was seen
    # outside. Read only: tasks go through create_tasks.
    class GetStakingPlan < Base
      arguments(
        properties: {
          map_id: { type: "integer", minimum: 1, description: :map_id },
          feature_ids: { type: "array", minItems: 1, maxItems: FieldDay::Staking::MOST, description: :feature_ids, items: { type: "integer", minimum: 1 } },
          fixed_points: { type: "array", minItems: 2, maxItems: 2, description: :fixed_points, items: { type: "string", pattern: "^[0-9]+(:[0-9]+)?$" } },
          spacing_m: { type: "integer", enum: FieldDay::Staking::SPACINGS, description: :spacing_m }
        },
        required: %w[map_id feature_ids]
      )
      hints

      OTHER_POINTS = 12

      def perform(map_id:, feature_ids:, fixed_points: nil, spacing_m: nil)
        map = find_map!(map_id)
        staking = FieldDay::Staking.for(map, ids: feature_ids, fixed: fixed_points, spacing: spacing_m)
        plan = staking.as_json
        {
          feature_ids: plan[:features].pluck(:id), name: plan[:label], shape: plan[:shape], spacing_m: plan[:spacing],
          length_m: plan[:length], length_on_ground_m: plan[:ground], drop_m: plan[:drop], has_to_be_level: plan[:levelLine],
          fixed_points: fixed_json(plan), stakes: plan[:stakes].map { stake_json(_1) }, diagonals_m: plan[:diagonals]&.pluck(:m),
          relief_tolerance_m: plan.dig(:tolerance, :m), relief_tolerance_stated: plan.dig(:tolerance, :stated),
          to_check: FieldDay::Doubts.new(staking).as_json.map { _1.transform_keys(taskId: :task_id) },
          taken_outside_on: plan[:takenOn], redrawn_since: plan[:changed] || nil, seen_outside: plan[:seen],
          saturday: FieldDay.saturday.iso8601, editor_url: map_url(map), note: t("tools.get_staking_plan.note")
        }.compact
      rescue FieldDay::Error => error
        raise ToolError, error.message
      end

      private
        # Never something that is only planned; empty when nothing stands near enough.
        def fixed_json(plan)
          fixed = plan[:fixed]
          chosen = %i[a b].filter_map { |mark| [ mark, point_json(fixed[mark]) ] if fixed[mark] }.to_h
          others = plan[:candidates].reject { |point| chosen.values.any? { _1[:key] == point[:key] } }
          { **chosen, between_m: fixed[:between], others: others.first(OTHER_POINTS).map { point_json(_1) } }.compact
        end

        def point_json(point) = { key: point[:key], feature_id: point[:featureId], name: point[:label], position: point.values_at(:lng, :lat) }

        def stake_json(stake)
          {
            n: stake[:n], position: stake.values_at(:lng, :lat), role: stake[:role], feature_id: stake[:featureId], name: stake[:label],
            from_a_m: stake.dig(:a, :m), from_b_m: stake.dig(:b, :m), from_a_down_the_slope_m: stake.dig(:a, :taut), from_b_down_the_slope_m: stake.dig(:b, :taut),
            wall_in_the_way: (%i[a b].select { stake.dig(_1, :hidden) }.presence), tapes_almost_in_line: stake.dig(:crossing, :weak),
            level_m: stake[:level], along_m: stake[:along], from_previous_m: stake[:fromPrevious]
          }.compact
        end

        def summarize_result(data) = { stakes: data[:stakes].size, length_m: data[:length_m] }
    end
  end
end

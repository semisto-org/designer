module Mcp
  module Tools
    # Sets the budget of a project's items by hand, when the accepted offer
    # does not give it (an offer made elsewhere, a change agreed with the
    # client), as « Modifier les budgets » does in « Budget du projet ».
    # Only the items passed change; null clears one, to read the offer again.
    # For the team that runs the project only. The answer carries what each
    # item was before, so a wrong figure is put back.
    class SetProjectBudget < Base
      requirement :write
      arguments(
        properties: {
          map_id: { type: "integer", minimum: 1, description: :map_id },
          items_eur: {
            type: "object", additionalProperties: false, minProperties: 1, description: :budget_items,
            properties: ProjectInvoice::ITEMS.index_with { { type: [ "number", "null" ], minimum: 0, maximum: ProjectInvoice::MAX_CENTS / 100 } }
          }
        },
        required: %w[map_id items_eur]
      )
      hints(read_only: false, destructive: false, idempotent: true)

      def perform(map_id:, items_eur:)
        map = find_map!(map_id)
        raise ToolError, t("errors.budget_not_allowed") unless ProjectInvoice.writable_by?(map, user)
        changes = items_eur.to_h.transform_keys(&:to_s).slice(*ProjectInvoice::ITEMS)
        previous = budgets(map).slice(*changes.keys)
        # Locked, so an item set at the same moment on the web is not lost.
        map.with_lock do
          overrides = map.budget_overrides.to_h
          changes.each { |item, euros| euros.nil? ? overrides.delete(item) : overrides[item] = (euros.to_d * 100).round }
          map.update!(budget_overrides: overrides)
        end
        budget = ProjectBudget.new(map)
        {
          map_id: map.id, url: "#{map_url(map)}/time_entries", previous_budget_eur: previous,
          items: budget.items.map { GetProjectBudget.item_json(_1) }, totals: GetProjectBudget.totals_json(budget.totals),
          next_step: t("notes.budget_set")
        }
      end

      private
        def budgets(map)
          ProjectBudget.new(map).items.to_h { [ _1[:key], { budget_eur: GetProjectBudget.euros(_1[:budgetCents]), budget_source: _1[:budgetSource] } ] }
        end

        def summarize_result(data) = { items: data[:previous_budget_eur].size }
    end
  end
end

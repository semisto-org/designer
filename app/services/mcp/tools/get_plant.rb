module Mcp
  module Tools
    # A species sheet, and where it is in the ground on other gardeners'
    # places that chose to show it (SharedPlantings: region and rounded
    # distance only, never the map, its address or its people), and the first
    # names of those who helped it into the catalogue (PlantContributors).
    class GetPlant < Base
      arguments(
        properties: { plant_id: { type: "integer", minimum: 1, description: :plant_id } },
        required: %w[plant_id]
      )
      hints

      def perform(plant_id:)
        sheet = PlantCatalog.find(plant_id, user:) || raise(ToolError, t("errors.plant_not_found", id: plant_id))
        species = PlantSpecies.find(plant_id)
        sheet.merge(sharedGardens: SharedPlantings.new(species, user).as_json, contributors: PlantContributors.new(species).first_names)
      end

      private
        def summarize_result(_data) = { found: 1 }
    end
  end
end

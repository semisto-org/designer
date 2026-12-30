# The plant catalogue: search (/plants) and species sheets (/plants/:id).
# Read-only in v1. Both answer JSON too, for the map editor's palette.
class PlantsController < ApplicationController
  def index
    search = PlantSearch.new(params, country: country, user: Current.user)
    return render json: search.as_json if json_request?

    render inertia: "plants/index", props: {
      search: search.as_json,
      vocabulary: vocabulary,
      region: region_json,
      catalogueSize: PlantSpecies.reviewed.count,
      # The species waiting for a catalogue reviewer, for the ones who review.
      toReview: Current.user&.can_review_catalogue? ? PlantSpecies.proposed.count + PlantCorrection.pending.count : nil
    }
  end

  def show
    species = PlantSpecies.visible_to(Current.user).with_photos
                          .includes(:genus, :common_names, :field_sources, :proposed_by, :reviewed_by, varieties: %i[common_names field_sources])
                          .find(params[:id].to_i)
    sheet = species.sheet_json
    return render json: { species: sheet } if json_request?

    # ?map= picks the place it is compared with (« Chez toi »).
    mine = SpeciesOnMyMaps.new(species, Current.user, map_id: params[:map])
    render inertia: "plants/show", props: {
      species: sheet,
      # Who added it, reviewed it, corrected it (first names and pictures).
      contributors: PlantContributors.new(species).as_json,
      growth: PlantGrowth::SpeciesYears.new(species).as_json,
      maps: -> { mine.maps_json },
      fit: -> { mine.fit_json },
      observations: PlantObservation.stats_for(species),
      # Where it grows on the maps this person can open (never another's).
      plantings: SpeciesPlantings.new(species, Current.user).as_json,
      # In the ground on other people's places, when their owners show it.
      sharedPlantings: SharedPlantings.new(species, Current.user).as_json,
      materials: PropagationRequest::MATERIALS,
      region: region_json,
      # « Suggérer une correction »: what can be corrected, for a signed-in person.
      correction: Current.user && species.review_status == "reviewed" ? correction_json(species) : nil
    }
  end

  private
    def correction_json(species)
      {
        fields: PlantCorrection::FIELDS,
        choices: PlantCorrection::SINGLE_FIELDS.index_with { PlantCorrection.keys_for(_1) },
        pending: species.corrections.pending.where(user: Current.user).count
      }
    end

    def json_request? = request.format.json? && !request.inertia?

    def region = @region ||= Region.default

    # Country for the « native » / « not invasive » filters: the one asked
    # (the map's, from the editor), else the default region's.
    def country
      asked = params[:country].to_s.upcase
      asked.match?(/\A[A-Z]{2}\z/) ? asked : region&.country_code
    end

    def region_json
      return nil unless region
      zone = region.setting(:climate, :hardiness_zone)
      { name: region.name, country: region.country_code, zone: zone.presence&.to_i }
    end

    def vocabulary
      {
        strata: PlantVocabulary::STRATA,
        plantType: PlantVocabulary.keys(:plant_type),
        exposures: PlantVocabulary.keys(:exposures),
        soilMoisture: PlantVocabulary.keys(:soil_moisture)
      }
    end
end

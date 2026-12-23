# The field labels of a map's plants: one A6 card per plant point, to print,
# laminate and tie to the plant (Eric's model, feedback 24). Each label says
# the plant's number on the plan, its names, its strata in nature and in the
# project (with the height it reaches there, a pollard staying low), how it
# is kept, its uses and services, its calendar (flowers, fruits, harvest,
# pruning) and when it went in the ground, plus the address its QR code opens.
#
#   PlantLabels.new(map, ids: [12, 14]).as_json[:labels].first
#   # => { id: 12, number: 123, name: "Tilleul à petites feuilles", latinName: "Tilia cordata",
#   #      nature: { strata: "canopy", heightMin: 20.0, heightMax: 30.0 },
#   #      project: { strata: "shrub", heightMax: 5.5 }, training: "pollard", … }
class PlantLabels
  # More would make a print job nobody can handle in one go.
  LIMIT = 800

  attr_reader :map

  # `ids`: only these plants (the ones ticked in the palette); nil: all of them.
  # `base_url`: the site's address, for the QR codes (« https://terranova.semisto.org »).
  def initialize(map, base_url:, ids: nil)
    @map = map
    @base_url = base_url.to_s.chomp("/")
    @ids = ids&.map(&:to_i)
  end

  def as_json(*)
    { labels:, total: features.size, truncated: features.size > LIMIT }
  end

  def labels
    @labels ||= features.first(LIMIT).map { |feature| label(feature) }
  end

  private
    def quantities = @quantities ||= map.planted_quantities

    # The project's plant points (never a neighbour's tree or an existing one),
    # in the order of their numbers.
    def features
      @features ||= begin
        scope = map.features.active.in_design.of_the_project.where(kind: PlantableFeature::PLANT)
        scope = scope.where(id: @ids) if @ids
        scope.to_a.sort_by { |f| [ f.plant_number || Float::INFINITY, f.id ] }
      end
    end

    def species_index
      @species_index ||= PlantSpecies.where(id: features.filter_map(&:plant_species_id)).includes(:common_names).index_by(&:id)
    end

    def variety_index
      @variety_index ||= PlantVariety.where(id: features.filter_map(&:plant_variety_id)).includes(:common_names).index_by(&:id)
    end

    def label(feature)
      species = species_index[feature.plant_species_id]
      variety = feature.plant_variety_id && variety_index[feature.plant_variety_id]
      base = { id: feature.id, number: feature.plant_number, featureName: feature.name.presence, url: feature_url(feature) }
      return base.merge(name: feature.name.presence) unless species

      training = feature.plant_training
      project_strata = quantities.strata_for([ species.id, variety&.id ]) || species.default_strata
      base.merge(
        name: species.common_name || species.latin_name,
        varietyName: variety&.name,
        latinName: variety ? variety.full_latin_name : species.latin_name,
        nature: { strata: species.default_strata, heightMin: species.height_min_m&.to_f, heightMax: species.height_max_m&.to_f },
        project: { strata: project_strata, heightMax: project_height(species, project_strata, training) },
        training:, graftForm: feature.properties["graft_form"].presence,
        edibleParts: species.edible_parts, edibleRating: species.edible_rating, medicinalRating: species.medicinal_rating,
        ecoServices: species.eco_services,
        months: {
          flowering: species.flowering_months, fruiting: species.fruiting_months,
          harvest: species.harvest_months, pruning: species.pruning_months
        },
        plantedOn: feature.properties["planted_on"].presence,
        plantedPrecision: feature.properties["planted_on_precision"].presence
      )
    end

    # How tall the plant grows as the project keeps it: between two cuts for a
    # pollard, a coppice or a chopped-and-dropped plant; the strata's usual
    # height when the project places it in another strata than its own;
    # nil when it grows as in nature (the label then repeats nothing).
    def project_height(species, strata, training)
      managed = PlantGrowth::Curve::MANAGED_SIZE[training.to_s]
      return managed.first if managed
      return nil if strata == species.default_strata

      PlantGrowth::HEIGHT_BY_STRATA[strata]
    end

    # The editor, opened on this plant's sheet (the QR code of the label).
    def feature_url(feature) = "#{@base_url}/maps/#{map.id}?feature=#{feature.id}"
end

# A species' size year after year, for its page in the catalogue (« Son
# année », « Elle grandit »): the curve of the 3D view and the MCP
# (PlantGrowth::Curve), for a plant left free, counted from its planting.
module PlantGrowth
  class SpeciesYears
    YEARS = 30

    def initialize(species)
      @species = species
    end

    # `sizes`: [height, spread] in metres at 1 year, 2 years…
    # `fruitsFrom`: only when the catalogue says it.
    def as_json(*)
      strata = @species.default_strata
      inputs = PlantGrowth.inputs(strata:, species: @species)
      {
        heightM: inputs[:heightM], spreadM: inputs[:spreadM], maturityYears: inputs[:maturityYears], indicative: inputs[:indicative],
        fruitsFrom: @species.production_start_year,
        sizes: (1..YEARS).map do |age|
          size = Curve.size_at(strata:, height: inputs[:heightM], spread: inputs[:spreadM], maturity: inputs[:maturityYears], age:)
          [ size[:height].round(2), size[:spread].round(2) ]
        end
      }
    end
  end
end

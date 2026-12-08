module Climate
  # The plants of a map grown in a pot and taken indoors for the winter
  # (MapFeature::Potted): what a frost forecast asks to bring in, and the
  # species the climate check no longer counts « à risque » because every
  # plant of them on the map is potted.
  class PottedPlants
    Plant = Data.define(:id, :name, :species_id, :cold_limit_c)

    def initialize(map)
      @map = map
    end

    def plants
      @plants ||= begin
        features = scope.potted.to_a
        species = PlantSpecies.where(id: features.filter_map { species_id(_1) }.uniq).index_by(&:id)
        features.map do |feature|
          sp = species[species_id(feature)]
          Plant.new(id: feature.id, name: feature.name.presence || sp&.common_name || sp&.latin_name || I18n.t("climate.potted.unnamed"),
                    species_id: sp&.id, cold_limit_c: sp && PlantTraits.from(sp).cold_limit_c)
        end
      end
    end

    def any? = plants.any?

    # The potted plants a night at `min_c` would hurt: those whose cold
    # limit it reaches, and those whose limit nobody knows (a pot freezes
    # through before the ground does). One name per plant name.
    def to_bring_in(min_c)
      plants.select { _1.cold_limit_c.nil? || _1.cold_limit_c >= min_c }.map(&:name).uniq
    end

    # Species whose every placed plant on the map is potted.
    def only_potted_species_ids
      @only_potted ||= begin
        potted = plants.filter_map(&:species_id).to_set
        in_ground = scope.where(kind: "plant").not_potted.filter_map { species_id(_1) }.to_set
        potted - in_ground
      end
    end

    private
      def scope = @map.features.active.in_design.of_the_project

      def species_id(feature)
        value = feature.properties["species_id"]
        value.to_s.match?(/\A\d+\z/) ? value.to_i : nil
      end
  end
end

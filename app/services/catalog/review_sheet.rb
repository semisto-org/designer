module Catalog
  # A species as its reviewer reads it: each value with what the pages say of
  # it and whether it needs a decision, the photos, the maps that use it, and
  # where the review stands. The same content feeds the screen and the MCP.
  class ReviewSheet
    def self.for_reviews(reviews)
      species = PlantSpecies.where(id: reviews.filter_map(&:species_id))
                            .includes(:common_names, :field_sources, :proposed_by, :genus, :value_checks).with_photos.index_by(&:id)
      neighbours = ReviewEvidence.neighbours(species.values)
      maps = maps_of(species.keys)
      reviews.map { |review| new(species[review.species_id], review:, neighbours:, maps: maps.fetch(review.species_id, 0)) }
    end

    # On how many maps each species is. Never which: a reviewer has no
    # business knowing other people's places.
    def self.maps_of(species_ids)
      PaletteItem.where(species_id: species_ids).joins(:map).merge(Map.active).group(:species_id).distinct.count(:map_id)
    end

    # Where the reading of its values by Jev stands.
    def self.check_state(species)
      requested, checked = species.values_check_requested_at, species.values_checked_at
      return "pending" if requested && (checked.nil? || checked < requested)
      return "error" if species.values_check_error.present?
      checked ? "done" : "none"
    end

    attr_reader :species, :review, :evidence

    def initialize(species, review: nil, neighbours: nil, maps: nil)
      @species = species
      @review = review
      @maps = maps
      @evidence = species && ReviewEvidence.new(species, neighbours:)
    end

    # What the reviewer still has to settle: the fields in question they have
    # not decided.
    def undecided
      return [] if species.nil? || review&.finished?
      evidence.to_decide - review&.decisions.to_h["fields"].to_h.keys
    end

    def as_json(*)
      return stub_json if species.nil?

      stub_json.merge(
        latinName: species.latin_name, commonName: species.common_name, slug: species.to_param,
        plantType: species.plant_type, genus: species.genus&.latin_name, family: species.family, gbifKey: species.gbif_key,
        otherNames: species.common_names.map { { name: _1.name, language: _1.language } },
        proposedBy: PlantContributors.first_name(species.proposed_by), proposedAt: species.created_at.iso8601,
        mapsCount: @maps || self.class.maps_of([ species.id ]).fetch(species.id, 0),
        check: self.class.check_state(species), naming: evidence.naming, doubtfulName: evidence.doubtful_name?,
        fields: ReviewFields.names.filter_map { field_json(_1) },
        photos: species.photos.filter_map { |photo| photo.as_json&.merge(id: photo.id) },
        decisions: review&.decisions || {}
      )
    end

    private
      def stub_json
        json = { id: species&.id || review.species_id, reviewId: review&.id, latinName: review&.latin_name, outcome: review&.outcome }
        return json unless review&.question
        json.merge(question: { text: review.question, by: PlantContributors.first_name(review.asked_by), at: review.asked_at&.iso8601,
                               answer: review.answer, answeredBy: PlantContributors.first_name(review.answered_by) })
      end

      def field_json(field)
        value = ReviewFields.value(species, field)
        said = evidence.for(field)
        return if value.blank? && said.empty? && ReviewFields::MAIN.exclude?(field)
        source = species.provenance_for(field) if value.present?
        { field:, value:, state: evidence.state(field), evidence: said, warning: evidence.warning(field),
          source: source&.source, crossCheckedWith: source&.cross_checked_with }.compact.merge(value:)
      end
  end
end

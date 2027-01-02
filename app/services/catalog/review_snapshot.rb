module Catalog
  # A sheet as it was just before it was published, kept on its review so
  # that « Annuler » or « Rouvrir la fiche » gives it back exactly: values,
  # names, provenance and the order of its photos.
  class ReviewSnapshot
    COLUMNS = (ReviewFields.names - ReviewFields::NAME_LANGUAGES.keys +
               %w[latin_name genus_id gbif_key family min_temperature_c review_status reviewed_by_id reviewed_at]).freeze
    SOURCE_COLUMNS = %w[field source upstream_source license url excerpt status cross_checked_with].freeze

    def self.take(species)
      {
        "columns" => species.attributes.slice(*COLUMNS),
        "names" => species.common_names.map { _1.attributes.slice("language", "name", "position") },
        "sources" => species.field_sources.map { _1.attributes.slice(*SOURCE_COLUMNS) },
        "photos" => species.all_photos.map { _1.attributes.slice("id", "position", "hidden") }
      }
    end

    # When nobody changed the species since: a correction accepted in between
    # must not be lost.
    def self.restorable?(review)
      species = review.species
      review.outcome.in?(%w[published rejected]) && species.present? && review.before.present? &&
        species.updated_at.utc.iso8601(6) == review.before["version"] &&
        species.corrections.where(status: "accepted", reviewed_at: review.finished_at..).none?
    end

    def self.restore!(review)
      species, before = review.species, review.before
      PlantSpecies.transaction do
        species.update!(before["columns"])
        species.common_names.delete_all
        before["names"].each { species.common_names.create!(_1) }
        species.field_sources.delete_all
        before["sources"].each { species.field_sources.create!(_1) }
        before["photos"].each { |photo| species.all_photos.where(id: photo["id"]).update_all(photo.slice("position", "hidden")) }
        review.update!(outcome: nil, finished_at: nil, before: nil, touched_at: Time.current)
      end
      species.reload
    end
  end
end

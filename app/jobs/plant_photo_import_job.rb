# Copies the photos a catalogue reviewer chose on iNaturalist onto a
# species' sheet (Catalog::ReviewPublisher). `chosen`: [{ "id", "part" }],
# read again from the same search, so nothing the browser sent is trusted.
class PlantPhotoImportJob < ApplicationJob
  queue_as :default
  discard_on ActiveRecord::RecordNotFound
  retry_on Providers::InaturalistPhotos::Unavailable, wait: 10.minutes, attempts: 5

  def perform(species_id, chosen, provider: Providers::InaturalistPhotos.build)
    return unless provider.available?
    species = PlantSpecies.find(species_id)
    ids = chosen.map { _1["id"].to_i }
    # A renamed species was searched under its former name.
    names = [ species.latin_name, *species.common_names.select { _1.language == "la" }.map(&:name) ]
    names.flat_map { ids.empty? ? [] : provider.for(_1) }.select { ids.include?(_1.id) }.uniq(&:id).sort_by { ids.index(_1.id) }.each do |photo|
      next if species.all_photos.exists?(file_title: "inaturalist-#{photo.id}")
      PlantPhoto.from_inaturalist(species, photo, provider.download(photo))
    end
  end
end

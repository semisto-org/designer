# What a reviewer reads next to a sheet: GBIF's names, the Wikipédia page,
# free photos, and the species it may duplicate. PFAF's page is never served:
# its values only cross-check.
class CatalogueReviews::SourcesController < ApplicationController
  include ReviewsCatalogue
  before_action :set_species

  PAGES = { "wikipedia_en" => "en", "wikipedia_fr" => "fr" }.freeze

  # Asks GBIF about the name and the common names, as each sheet opens, then
  # gives the sheet's fields it speaks of. Species imported from a list never
  # went through the check of Catalog::SpeciesProposal, so a name GBIF accepts
  # as is gets its key and family here.
  def gbif
    Catalog::ReviewEvidence.new(@species).gbif!
    sheet = Catalog::ReviewSheet.new(@species).as_json
    names = Array(Providers::Gbif.build.known_common_names(@species.gbif_key || sheet.dig(:naming, :key)))
    render json: {
      naming: sheet[:naming], doubtfulName: sheet[:doubtfulName], family: sheet[:family], gbifKey: sheet[:gbifKey],
      fields: sheet[:fields].select { Catalog::ReviewFields::NAME_LANGUAGES.key?(_1[:field]) },
      names: names.select { _1.language.in?(%w[fr nl]) }.group_by(&:language).flat_map { |_, list| list.first(5).map(&:as_json) }
    }
  rescue Providers::Gbif::Unavailable
    render json: { unavailable: true }
  end

  # The article, section by section, to read and to quote (CC BY-SA 4.0).
  def page
    language = PAGES[params[:page]] or return head(:not_found)
    pages = Providers::PlantPages.build
    return render(json: { unavailable: true }) unless pages.available?
    article = names.lazy.map { |name|
      Rails.cache.fetch([ "plant-article", language, name ], expires_in: 7.days) { pages.article(name, language).to_h }
    }.find(&:present?)
    return render(json: { missing: true }) if article.blank?
    render json: { title: article[:title], url: article[:url], lang: language,
                   sections: article[:sections].map { |heading, text| { heading:, paragraphs: text.split("\n").compact_blank } } }
  rescue Providers::PlantPages::Unavailable
    render json: { unavailable: true }
  end

  def photos
    provider = Providers::InaturalistPhotos.build
    render json: { photos: Array(names.lazy.map { provider.for(_1) }.find(&:present?)).map(&:as_json) }
  rescue Providers::InaturalistPhotos::Unavailable
    render json: { unavailable: true, photos: [] }
  end

  # The values of a species of the catalogue, to merge this one into it.
  def compare
    target = PlantSpecies.reviewed.includes(:common_names).with_photos.find(params[:with])
    render json: { id: target.id, latinName: target.latin_name, commonName: target.common_name, slug: target.to_param, photo: target.photo_json,
                   values: Catalog::ReviewFields.names.index_with { Catalog::ReviewFields.value(target, _1) } }
  end

  # Has the pages read again.
  def check
    return refuse(:jev_unavailable) unless Providers::Jev.build.available?
    @species.update_columns(values_check_requested_at: Time.current)
    PlantValueCheckJob.perform_later(@species.id)
    head :no_content
  end

  private
    # A misspelt or outdated name finds no page nor photo: GBIF's comes next.
    def names = [ @species.latin_name, Catalog::ReviewEvidence.new(@species).naming&.dig(:suggestedName) ].compact
end

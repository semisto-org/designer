# The whole stock waiting for review: what is ready to join the catalogue in
# one go, what needs a look, who has what, and the corrections people
# suggested for species already in it.
#
# Jev can check each species' values against open pages first
# (Catalog::ValueCheck, `check`). A species is « ready » when GBIF knows its
# name and no page contradicts a value.
class CatalogueReviews::StocksController < ApplicationController
  include ReviewsCatalogue

  STATES = %w[ready attention unchecked].freeze

  def show
    species = PlantSpecies.proposed.includes(:common_names, :proposed_by, :value_checks).order(:created_at, :id).to_a
    maps = Catalog::ReviewSheet.maps_of(species.map(&:id))
    reviews = PlantReview.taken.includes(:user, :asked_by).index_by(&:species_id)
    proposals = species.map { |s| proposal_json(s, maps.fetch(s.id, 0), reviews[s.id]) }
                       .sort_by.with_index { |p, i| [ STATES.index(p[:state]), i ] }
    render inertia: "catalogue_reviews/stock", props: {
      proposals:,
      summary: STATES.index_with { |state| proposals.count { _1[:state] == state } },
      # Corrections suggested for species already in the catalogue.
      corrections: PlantCorrection.pending.includes(:user, species: :common_names).order(:created_at).map(&:as_json),
      jevAvailable: Providers::Jev.build.available?
    }
  end

  # Asks Jev to read the pages of every species not checked yet, in the
  # background; the page follows the verdicts as they come.
  def check
    unless Providers::Jev.build.available?
      return redirect_to(catalogue_reviews_stock_path, alert: t("plant_review.flash.jev_unavailable"), status: :see_other)
    end
    ids = PlantSpecies.proposed.where(values_checked_at: nil, values_check_requested_at: [ nil, ..1.hour.ago ]).ids
    PlantSpecies.where(id: ids).update_all(values_check_requested_at: Time.current)
    ids.each { PlantValueCheckJob.perform_later(_1) }
    redirect_to catalogue_reviews_stock_path, notice: t("plant_review.flash.checking", count: ids.size), status: :see_other
  end

  # Accepts, in one go, the species the reviewer saw under « Prêtes à
  # accepter » (`ids`). The state is computed again here, so a species that
  # changed since the page opened (a new verdict, a name GBIF no longer knows,
  # someone reviewing it) waits for a look. Their values stay « to verify »,
  # but for the ones a page confirms.
  def accept_ready
    species = PlantSpecies.proposed.where(id: Array(params[:ids]).map(&:to_i)).includes(:value_checks).order(:id).to_a
    taken = PlantReview.taken.where(species_id: species.map(&:id)).pluck(:species_id)
    accepted = species.select { ready?(_1) && taken.exclude?(_1.id) }.count do |s|
      Catalog::ReviewPublisher.new(s, reviewer: Current.user).call
    rescue Catalog::ReviewDecisions::Invalid
      false
    end
    skipped = species.size - accepted
    notice = t("plant_review.flash.accepted_batch", count: accepted)
    notice = "#{notice} #{t('plant_review.flash.batch_skipped', count: skipped)}" if skipped.positive?
    redirect_to catalogue_reviews_stock_path, notice:, status: :see_other
  end

  private
    def ready?(species)
      Catalog::ReviewSheet.check_state(species) == "done" && species.gbif_key.present? && species.value_checks.none? { _1.verdict == "contradicted" }
    end

    def proposal_json(species, maps, review)
      check = Catalog::ReviewSheet.check_state(species)
      state = if check != "done" then "unchecked"
      elsif ready?(species) then "ready"
      else "attention"
      end
      {
        id: species.id, latinName: species.latin_name, commonName: species.common_name, slug: species.to_param, state:, check:,
        contradicted: species.value_checks.count { _1.verdict == "contradicted" }, knownName: species.gbif_key.present?,
        proposedBy: PlantContributors.first_name(species.proposed_by), proposedAt: species.created_at.iso8601, mapsCount: maps,
        # Who has it in hand, or whose question it carries.
        heldBy: review && { mine: review.user_id == Current.user.id, asking: review.asking?,
                            firstName: PlantContributors.first_name(review.user || review.asked_by) }
      }
    end
end

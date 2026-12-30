# What the catalogue review screens share: only reviewers and admins enter
# (the others do not even learn that the page exists), and the species comes
# with its open review.
module ReviewsCatalogue
  extend ActiveSupport::Concern

  included do
    before_action :require_reviewer!
  end

  private
    def require_reviewer!
      head :not_found unless Current.user&.can_review_catalogue?
    end

    def lot = @lot ||= Catalog::ReviewLot.new(Current.user)

    def set_species
      @species = PlantSpecies.proposed.find(params[:id])
    end

    def set_open_review
      set_species
      @review = PlantReview.unfinished.find_by(species: @species)
    end

    # The sheet must be in this person's hands: after a week it may have gone
    # to someone else.
    def require_hold!
      set_open_review
      refuse(:not_held, status: :conflict) unless @review&.held_by?(Current.user)
    end

    def refuse(key, status: :unprocessable_entity, field: nil)
      render json: { error: key, field:, message: t("plant_review.errors.#{key}") }.compact, status:
    end

    def sheet_json(review) = Catalog::ReviewSheet.for_reviews([ review ]).sole.as_json

    # Starts the reading of the sheets no page was compared with yet.
    def read_pages(species)
      return unless Providers::Jev.build.available?
      ids = species.select { |s| Catalog::ReviewSheet.check_state(s) == "none" || (Catalog::ReviewSheet.check_state(s) == "done" && s.value_checks.all? { _1.findings.empty? }) }.map(&:id)
      PlantSpecies.where(id: ids).update_all(values_check_requested_at: Time.current)
      ids.each { PlantValueCheckJob.perform_later(_1) }
    end
end

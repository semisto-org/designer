# The review of the plants waiting to join the shared catalogue, for the
# catalogue reviewers (User#can_review_catalogue?): their lot of sheets
# (Catalog::ReviewLot), each value next to what the pages say of it, and the
# decision that ends a sheet: published, merged into the species it
# duplicates, or kept off the shared catalogue.
#
# Everything a reviewer decides is saved as they go (`update`), so a sheet can
# be left and taken up again; the species itself only changes when they
# publish it (Catalog::ReviewPublisher).
class CatalogueReviewsController < ApplicationController
  include ReviewsCatalogue

  before_action :require_hold!, only: %i[update publish reject ask]

  def index
    reviews = lot.reviews
    render inertia: "catalogue_reviews/index", props: {
      sheets: -> { Catalog::ReviewSheet.for_reviews(reviews).map(&:as_json) },
      # The other reviewers' questions, with the sheet as they left it.
      questions: -> { Catalog::ReviewSheet.for_reviews(lot.questions).map(&:as_json) },
      stock: -> { { free: Catalog::ReviewLot.free.count, corrections: PlantCorrection.pending.count } },
      fields: Catalog::ReviewFields.as_json,
      lotSize: Catalog::ReviewLot::SIZE
    }
  end

  # Keeps what was decided so far.
  def update
    @review.update!(decisions: read_decisions.as_json, touched_at: Time.current)
    head :no_content
  end

  def publish
    decisions = read_decisions(strict: true)
    PlantReview.transaction do
      before = Catalog::ReviewSnapshot.take(@species)
      result = Catalog::ReviewPublisher.new(@species, reviewer: Current.user, decisions:).call
      merged = decisions.merge?
      finish(merged ? "merged" : "published", decisions, species: merged ? nil : result,
             before: merged ? nil : before.merge("version" => version(result)))
    end
    render json: { sheet: sheet_json(@review.reload) }
  rescue Catalog::ReviewDecisions::Invalid => error
    refuse(error.key, field: error.field)
  end

  # Kept for the maps that use it, never shown to anyone else.
  def reject
    before = Catalog::ReviewSnapshot.take(@species)
    @species.update!(review_status: "rejected", reviewed_by: Current.user, reviewed_at: Time.current)
    finish("rejected", read_decisions, species: @species, before: before.merge("version" => version(@species)))
    render json: { sheet: sheet_json(@review) }
  end

  # Takes a sheet this person published or set aside back into their lot, as
  # it was. A merged one is gone: the maps have moved to the other species.
  def reopen
    review = PlantReview.where(user: Current.user, species_id: params[:id]).where.not(finished_at: nil).order(:finished_at).last
    return head(:not_found) unless review
    return refuse(:not_restorable, status: :conflict) unless Catalog::ReviewSnapshot.restorable?(review)
    Catalog::ReviewSnapshot.restore!(review)
    render json: { sheet: sheet_json(review) }
  end

  # « Demander un avis »: the sheet leaves the lot with what was decided.
  def ask
    question = params[:question].to_s.strip
    return refuse(:question_blank) if question.blank?
    @review.update!(decisions: read_decisions.as_json) if params[:decisions]
    @review.ask!(question.first(2000))
    render json: { sheet: sheet_json(@review) }
  end

  def answer
    set_open_review
    answer = params[:answer].to_s.strip
    return refuse(:answer_blank) if answer.blank?
    return refuse(:already_answered, status: :conflict) unless @review&.asking?
    @review.answer!(answer.first(2000), by: Current.user)
    head :no_content
  end

  private
    def read_decisions(strict: false)
      raw = params[:decisions]
      Catalog::ReviewDecisions.new(raw.is_a?(ActionController::Parameters) ? raw : {}, strict:)
    end

    def finish(outcome, decisions, species:, before:)
      @review.finish!(outcome, by: Current.user, before:, species:)
      @review.update!(decisions: decisions.as_json)
    end

    def version(species) = species.reload.updated_at.utc.iso8601(6)
end

# The offer builder of a map: one full page (Inertia) where the team sees
# what the map measures, picks its pricing, fills its internal sheet,
# corrects the computed lines and saves versions; its JSON for the editor
# panel; and the autosave of the working offer (optimistic locking with
# lock_version).
#
# Whoever may not use it (Offer.usable_by?) gets the page with what to do
# to use it, never the numbers.
module Maps
  class OffersController < ApplicationController
    include OfferScoped

    before_action :require_editor!, only: %i[update accept_letter reject_letter]

    def show
      respond_to do |format|
        format.html do
          render inertia: "maps/offers/show", props: page_props
        end
        format.json do
          # ?live=1: the whole working offer, for a teammate's open page to catch up.
          next render(json: { offer: offer_json, measures: measures_json, result: result_json, versions: versions_json }) if params[:live].present?
          render json: { offer: offer_json.slice(:persisted, :updatedAt, :formulas), totals: @offer.result["totals"], precision: @offer.result["precision"], versions: versions_json }
        end
      end
    end

    def update
      @offer.offer_template = template_param if params[:offer]&.key?(:template_id)
      attributes = offer_params
      @offer.set_formula_inputs(@formula, attributes.delete(:inputs)) if attributes.key?(:inputs)
      @offer.assign_attributes(attributes)
      @offer.updated_by = Current.user
      if @offer.save
        render json: { offer: offer_json, measures: measures_json, result: result_json }
      else
        render_errors @offer
      end
    rescue ActiveRecord::StaleObjectError, ActiveRecord::RecordNotUnique
      @offer = @map.reload.offer
      @formula = Offer::Formulas::MAIN unless @offer.formula?(@formula)
      render json: { message: t("offers.errors.stale"), offer: offer_json, measures: measures_json, result: result_json }, status: :conflict
    end

    # The client document of the working offer, as the client would read it
    # once saved: to reread before saving a version, or to download as Word.
    def preview
      document = Offer::ClientDocument.for(@offer, map: @map, issuer: offer_issuer)
      respond_to do |format|
        format.html do
          render inertia: "maps/offers/version", props: client_document_props(document).merge(
            preview: true,
            version: {
              label: t("offers.document.preview_label"), createdAt: Time.current.iso8601,
              inputs: @offer.inputs, measures: @offer.measures.to_h, result: @offer.result, terms: document.terms,
              formulas: document.formulas
            }
          )
        end
        format.docx { send_docx(document, label: t("offers.document.preview_label"), date: Date.current) }
      end
    end

    # The letter the AI proposed becomes the offer's letter (the team edits it after).
    def accept_letter
      draft = @offer.inputs.dig("document", "letter_draft")
      return render(json: { message: t("offers.document.no_draft") }, status: :not_found) unless draft
      change_document { _1.merge("letter" => draft["body"]).except("letter_draft") }
    end

    def reject_letter
      change_document { _1.except("letter_draft") }
    end

    private
      def change_document
        inputs = @offer.inputs.deep_dup
        inputs["document"] = yield(inputs["document"].to_h)
        @offer.update!(inputs:, updated_by: Current.user)
        # The letter is the offer's own: answer with its own formula.
        @formula = Offer::Formulas::MAIN
        render json: { offer: offer_json, measures: measures_json, result: result_json }
      end

      def page_props
        base = {
          map: @map.as_inertia(Current.user).slice(:id, :name, :address, :areaM2, :role, :teamId)
            .merge(offerBuilder: Offer.shown_to?(@map, Current.user), timeEntries: TimeEntry.tab_for?(@map, Current.user)),
          team: @map.organization && { name: @map.organization.name, member: @map.organization.member?(Current.user) },
          canUseOffers: offer_access?, unavailableReason: (unavailable_reason unless offer_access?)
        }
        return base unless offer_access?
        base.merge(
          offer: offer_json, measures: measures_json, result: result_json, versions: versions_json,
          catalog: catalog_json, templates: templates_json,
          canEdit: %w[owner editor].include?(@role) && !@map.read_only_by_plan?
        )
      end

      def unavailable_reason
        return "not_member" if @map.organization
        @map.owner_id == Current.user&.id ? "no_plan" : "not_owner"
      end

      def templates_json
        OfferTemplate.where(owner: OfferTemplate.account_for(@map)).ordered.map { { id: _1.id, name: _1.name, clientTypes: _1.client_types } }
      end

      # nil (or blank): Semisto's pricing. Else a template of the map's account.
      def template_param
        id = params.dig(:offer, :template_id).presence
        id && OfferTemplate.where(owner: OfferTemplate.account_for(@map)).find(id)
      end

      def offer_params
        offer = params.require(:offer)
        # The inputs document is whitelisted and typed by Offer::Inputs.
        { inputs: offer[:inputs].respond_to?(:to_unsafe_h) ? offer[:inputs].to_unsafe_h : {}, lock_version: offer[:lock_version] }.compact
      end

      def catalog_json
        {
          phases: Offer::Pricing::PHASES,
          services: Offer::Pricing::SERVICES,
          adjustmentPresets: Offer::Inputs::ADJUSTMENT_PRESETS.map { |key, (pct, phase)| { key:, pct:, phase: } }
        }
      end
  end
end

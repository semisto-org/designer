# The formulas of an offer (Offer::Formulas): add one copied from another,
# rename it, mark it recommended, take it out. Each answers with the list
# the builder shows; its pricing is saved by the offer's own autosave
# (PATCH /maps/:id/offer?formula=…).
module Maps
  class OfferFormulasController < ApplicationController
    include OfferScoped

    before_action :require_editor!
    before_action :require_formula!, only: %i[update destroy]

    def create
      key = @offer.add_formula(from: params[:from].presence || Offer::Formulas::MAIN, name: params[:name])
      return render(json: { message: t("offers.formulas.too_many", count: Offer::Formulas::MAX) }, status: :unprocessable_entity) unless key
      save_and_answer(key, status: :created)
    end

    def update
      @offer.rename_formula(params[:key], params[:name]) if params.key?(:name)
      @offer.recommend_formula(params[:key], ActiveModel::Type::Boolean.new.cast(params[:recommended])) if params.key?(:recommended)
      save_and_answer(params[:key])
    end

    def destroy
      @offer.remove_formula(params[:key])
      save_and_answer(@offer.multiple_formulas? && @offer.formula?(params[:key]) ? params[:key] : Offer::Formulas::MAIN)
    end

    private
      def require_formula!
        render json: { message: t("offers.formulas.not_found") }, status: :not_found unless @offer.formula?(params[:key])
      end

      def save_and_answer(key, status: :ok)
        @offer.updated_by = Current.user
        if @offer.save
          render json: { formula: key, formulas: @offer.formulas_summary }, status:
        else
          render_errors @offer
        end
      rescue ActiveRecord::StaleObjectError
        render json: { message: t("offers.errors.stale") }, status: :conflict
      end
  end
end

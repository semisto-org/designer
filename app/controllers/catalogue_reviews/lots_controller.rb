# The sheets a reviewer takes to review, and gives back.
class CatalogueReviews::LotsController < ApplicationController
  include ReviewsCatalogue

  # The next ones of the stock, or the one chosen there (`species_id`).
  def create
    if params[:species_id]
      species = PlantSpecies.proposed.find(params[:species_id])
      review = lot.claim!(species)
      return redirect_to(catalogue_reviews_stock_path, alert: t("plant_review.flash.taken", name: species.latin_name), status: :see_other) unless review
      read_pages([ species ])
      return redirect_to(catalogue_reviews_path(sheet: species.id), status: :see_other)
    end
    taken = lot.take!
    read_pages(PlantSpecies.where(id: taken.map(&:species_id)).includes(:value_checks))
    redirect_to catalogue_reviews_path, status: :see_other
  end

  def destroy
    lot.release!
    redirect_to catalogue_reviews_path, notice: t("plant_review.flash.released"), status: :see_other
  end
end

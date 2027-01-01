# The species that could hold each place of a guild on this land, and those a
# word finds (« fixatrice », « consoude »), for the ink of the 3D view
# (relief/guild, GuildOffers). Only read: a species enters the design when it
# is planted, never here.
module Maps
  class GuildOffersController < ApplicationController
    include MapScoped
    include TriesStrokeHand

    before_action :require_stroke_hand!
    before_action :set_map
    before_action :require_editor!

    def show
      offers = GuildOffers.new(@map, user: Current.user)
      return render json: offers if params[:q].blank?

      found = offers.search(params[:q])
      render json: { role: found[:role], offers: found[:offers].map(&:as_json) }
    end
  end
end

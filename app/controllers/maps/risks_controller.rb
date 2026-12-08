# « Risques extrêmes » of a map (Risks::Assessment): fire, frost, wind, heavy
# rain, overhead lines and falling trees, each with where, why and what to
# do. Anyone who opens the map reads it; the overhead lines only come with
# `networks=1`, which the editor sends while the networks layer is shown,
# and only for those who may see networks (its editors).
module Maps
  class RisksController < ApplicationController
    include MapScoped

    before_action :set_map

    def show
      networks = params[:networks].present? && @map.editable_by?(Current.user)
      render json: Risks::Assessment.new(@map, include_networks: networks).as_json.merge(networks:)
    end
  end
end

# « La balade », as the person who composes it reads it (relief/walk).
module Maps
  class ClientWalksController < ApplicationController
    include ClientWalkScoped

    skip_before_action :require_editor!
    def show = render(json: walk_json)
  end
end

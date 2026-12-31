# The walk as the client will see it: the copy is made here, looked at by the
# person who composes, and given as it is (Maps::ClientWalks::LinksController).
module Maps
  module ClientWalks
    class EditionsController < ApplicationController
      include ClientWalkScoped
      include ServesClientWalk

      before_action :require_open_channel!, only: :create
      before_action :set_edition, except: :create

      # version: given at once from the walk one composes, it must be the one that was read there.
      def create
        return render(json: { message: t("relief_walk.errors.moved"), walk: walk_json }, status: :conflict) if params[:version].present? && params[:version] != walk.version
        raise ClientWalk::Refused, t("relief_walk.errors.empty") if walk.stops.empty?
        edition = ClientWalkEdition.freeze!(walk, exaggeration: params[:exaggeration])
        render json: { id: edition.id, path: map_client_walk_edition_path(@map, edition) }, status: :created
      end

      # The very page of the client, fed by the very same copy.
      def show
        guest = @channel.guests.active.find_by(id: params[:guest]) || walk.guests.first || @channel.guests.active.order(:id).first
        response.set_header("Cache-Control", "private, no-store")
        render inertia: "client_walks/show", props: walk_props(
          @edition, guest:, host: Walks::Said.called(guest ? @channel.host_for(guest) : Current.user), open: true,
          file: ->(kind) { file_map_client_walk_edition_path(@map, @edition, kind) }, around: ->(kind) { around_map_client_walk_edition_path(@map, @edition, kind) }
        ).merge(preview: { mapId: @map.id, editionId: @edition.id, shared: @edition.shared?, desk: walk_json.except(:stops, :answers, :elsewhere) })
      end

      def file = send_walk_file(@edition, params[:kind])
      def around = send_walk_around(@edition, params[:kind])

      private
        def set_edition
          @edition = walk.editions.find(params[:id])
        end
    end
  end
end

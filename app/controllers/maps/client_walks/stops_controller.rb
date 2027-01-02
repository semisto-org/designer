# One stop at a time, so that two people composing never undo each other:
# keep one ({ stop, at }), change what is named of it or its place ({ stop: { name }, at }), take it away.
module Maps
  module ClientWalks
    class StopsController < ApplicationController
      include ClientWalkScoped

      before_action :require_open_channel!

      def create
        walk.keep!(asked, at: params[:at])
        render json: walk_json, status: :created
      end

      def update
        walk.edit!(params[:id], asked) if params[:stop].present?
        walk.move!(params[:id], params[:at]) if params[:at].present?
        render json: walk_json
      end

      def destroy
        stop, at = walk.remove!(params[:id])
        render json: walk_json.merge(taken: { stop:, at: })
      end

      private
        # Each key is read, bounded or dropped by Walks::Stop.
        def asked = params.require(:stop).to_unsafe_h
    end
  end
end

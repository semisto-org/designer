# Giving the walk to someone, and taking it back at once.
module Maps
  module ClientWalks
    class LinksController < ApplicationController
      include ClientWalkScoped

      # Taken back at any time, on an archived map or after the plan too.
      skip_before_action :require_editor!, only: :destroy
      before_action :require_open_channel!, only: :create
      # An address typed here receives the conversation's e-mails later on.
      rate_limit to: 20, within: 1.hour, only: :create, by: -> { Current.user&.id || request.remote_ip },
        with: -> { render json: { message: t("messages.client.errors.rate_limited") }, status: :too_many_requests }

      # { edition_id, guest_id } or { edition_id, guest: { name, email } }: what was looked at, to someone of the conversation.
      def create
        edition = walk.editions.find(params.require(:edition_id))
        guest = nil
        ClientWalk.transaction do
          guest = invited
          edition.share! unless edition.shared?
          guest.open_walk!
        end
        render json: { link: { guestId: guest.id, name: guest.name, path: guest.walk_path }, walk: walk_json }, status: :created
      end

      # Their link stops at once; the last one gone, the copy and its files are erased.
      def destroy
        @channel.guests.find(params[:id]).close_walk!
        render json: { walk: walk_json }
      end

      private
        # Being added sends nothing by itself (Clients::Delivery).
        def invited
          return @channel.guests.active.find(params[:guest_id]) if params[:guest_id].present?
          asked = params.require(:guest).permit(:name, :email)
          ClientGuest.invite!(@channel, name: asked[:name], email: asked[:email], by: Current.user)
        end
    end
  end
end

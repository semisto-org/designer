# The people on the other side of a project's client channel (ClientGuest):
# who they are, inviting one, taking one out.
module Maps
  class ClientGuestsController < ApplicationController
    include ClientChannelScoped

    before_action :require_open_channel!, only: :create
    # Our e-mails go to whatever address is typed here.
    rate_limit to: 20, within: 1.hour, only: :create, by: -> { Current.user.id },
      with: -> { render json: { message: t("messages.client.errors.rate_limited") }, status: :too_many_requests }

    def index
      render json: guests_json
    end

    # `message`: the first words, sent by e-mail like any other. Being added to
    # the channel sends nothing by itself (Clients::Delivery).
    def create
      attrs = params.require(:guest).permit(:name, :email, :message)
      guest = ClientGuest.transaction do
        ClientGuest.invite!(@channel, name: attrs[:name], email: attrs[:email], by: Current.user).tap do
          @channel.messages.create!(author: Current.user, body: attrs[:message]) if attrs[:message].present?
        end
      end
      render json: guests_json.merge(invited: guest.id), status: :created
    rescue ActiveRecord::RecordInvalid => error
      render_errors(error.record)
    end

    # Taken out: their link stops at once, what they wrote stays.
    def destroy
      @channel.guests.active.find(params[:id]).revoke!
      render json: guests_json
    end

    private
      def guests_json
        guests = @channel.guests.active.order(:id).to_a
        { guests: guests.map(&:as_inertia), suggestions: suggestions(guests), replyByEmail: Clients::ReplyAddress.configured? }
      end

      # The people behind the project, as its sheet names them.
      def suggestions(guests)
        known = guests.map(&:email)
        Array(@map.project_sheet.section("who")["people"]).filter_map do |person|
          email = person["email"].to_s.strip.downcase
          { name: person["name"], email: } if email.match?(URI::MailTo::EMAIL_REGEXP) && known.exclude?(email)
        end.uniq { _1[:email] }
      end
  end
end

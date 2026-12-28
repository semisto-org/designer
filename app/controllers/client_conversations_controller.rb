# The page of a project's client (ClientGuest): GET /conversation/:token, no
# account, never indexed. They read and hear what the team said, answer, show
# a spot of their land and send a photo or their voice. The token is the permission: every file is
# checked against it, and only files joined to a message of this very
# conversation are served.
class ClientConversationsController < ApplicationController
  include ServesMapDocuments
  include VoicedMessages

  allow_unauthenticated_access
  before_action { response.set_header("X-Robots-Tag", "noindex, nofollow") }
  # The address opens the conversation: it is not told to the sites a link leads to.
  before_action { response.set_header("Referrer-Policy", "no-referrer") }
  before_action :require_guest
  rate_limit to: 20, within: 1.minute, only: :create,
    with: -> { render json: { message: t("messages.client.page.errors.rate_limited") }, status: :too_many_requests }

  LINK_LIFETIME = 5.minutes
  VIDEO_LINK_LIFETIME = 3.hours
  PHOTO_SIZES = %w[thumb large video].freeze

  def show
    guest.update_column(:locale, params[:lang]) if self.class.locale_codes.include?(params[:lang]) && guest.locale != params[:lang]
    @private_page = true
    render inertia: "client_conversations/show", props: { conversation: conversation.as_json }
  end

  # The messages again, asked by the open page every few seconds.
  def messages
    render json: conversation.messages
  end

  def create
    return render(json: { message: t("messages.client.page.closed") }, status: :forbidden) unless guest.client_channel.chat_open?
    attrs = params.require(:message).permit(:body, :lng, :lat, :file)
    location = [ attrs[:lng], attrs[:lat] ] if attrs[:lng].present? && attrs[:lat].present?
    file = attrs[:file] if attrs[:file].is_a?(ActionDispatch::Http::UploadedFile)
    parent = guest.client_channel.messages.visible.find_by(id: params[:message][:parent_id]) if params[:message][:parent_id].present?
    voice = read_voice(params[:message][:voice]) if params[:message][:voice].present?
    return refuse_voice if params[:message][:voice].present? && voice.nil?
    message = Clients::Post.new(guest, body: attrs[:body], file:, location:, voice:, parent:).call
    guest.update_column(:last_read_at, Time.current)
    render json: conversation.message(message), status: :created
  rescue Clients::Post::FileRefused => error
    render json: { message: error.message }, status: :unprocessable_entity
  rescue ActiveRecord::RecordInvalid => error
    render_errors(error.record)
  end

  # They have the page before their eyes: told by the page itself, so that a
  # mail scanner opening the link does not read in their place.
  def read
    guest.update_column(:last_read_at, Time.current)
    head :no_content
  end

  # Whether the team's messages also come by e-mail.
  def update
    guest.update!(emails: ActiveModel::Type::Boolean.new.cast(params[:emails]))
    render json: { emails: guest.emails }
  end

  # The sound of a spoken message.
  def voice
    serve_voice(guest.client_channel.messages.visible.find(params[:id]))
  end

  def photo
    photo = joined(MapPhoto, :map_photo_id)
    return head :not_found unless photo.image.attached?
    size = params[:size].presence_in(PHOTO_SIZES) || "large"
    size = "large" if size == "video" && !photo.video?
    # Never the original: its EXIF block stays with the team.
    target = size == "video" ? photo.player_blob : photo.still(size.to_sym).processed
    expires_in LINK_LIFETIME - 1.minute, private: true
    redirect_to stored_file_url(target, expires_in: size == "video" ? VIDEO_LINK_LIFETIME : LINK_LIFETIME), allow_other_host: true
  rescue ActiveStorage::Error, Vips::Error, ImageProcessing::Error => error
    Rails.logger.warn("[client conversations] no #{params[:size]} for photo #{params[:id]}: #{error.class}: #{error.message}")
    head :not_found
  end

  def document
    serve_document(joined(MapDocument, :map_document_id))
  end

  private
    def guest
      return @guest if defined?(@guest)
      @guest = ClientGuest.active.includes(client_channel: :map).find_by(token: params[:token].to_s)
    end

    def require_guest
      return if guest
      respond_to do |format|
        format.html do
          @private_page = true
          render inertia: "client_conversations/gone", status: :gone
        end
        format.any { head :gone }
      end
    end

    def conversation = @conversation ||= Clients::Conversation.new(guest)

    def joined(model, column)
      model.find(guest.client_channel.messages.visible.where(column => params[:id]).pick(column) || raise(ActiveRecord::RecordNotFound))
    end

    # The page speaks the language they were invited in.
    def page_locale = guest&.locale

    # Theirs alone, not the browser's choice for the rest of the site.
    def remember_locale(_code) = nil
end

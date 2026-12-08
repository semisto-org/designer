# The client deliverable (« Livrable client »): GET /livrable/:token, no
# account needed, never indexed. The plan is the snapshot the team published
# (MapPublication of kind « deliverable »); the documents, photos, videos and
# soil analyses are those the team marks for it, read live
# (Deliverable::Contents). Every file is checked again here (token live, file
# still marked) before a short-lived storage link is handed out.
class DeliverablesController < ApplicationController
  include PublicMeta
  include ServesMapDocuments

  allow_unauthenticated_access
  before_action { response.set_header("X-Robots-Tag", "noindex, nofollow") }
  before_action :set_deliverable

  LINK_LIFETIME = 5.minutes
  PHOTO_SIZES = %w[thumb large video].freeze

  def show
    return render(inertia: "deliverables/gone", props: { title: @publication.title }, status: :gone) unless @publication.live?
    # « Se connecter » from the garden calendar: back here once signed in.
    if params[:sign_in].present? && !authenticated?
      session[:return_to_after_authenticating] = deliverable_url(@publication.token)
      return redirect_to(new_session_path)
    end
    count_visit
    render inertia: "deliverables/show", props: @publication.as_public.merge(
      path: @publication.page_path,
      contents: Deliverable::Contents.new(@map, token: @publication.token).as_json,
      plants: Deliverable::Plants.new(@publication).as_json,
      madeBy: made_by,
      tasks: tasks_access
    ), meta: meta_tags(title: @publication.title, description: @publication.description.presence || t("deliverables.meta.description"))
  end

  # /livrable/:token/documents/:id/file?size=thumb|large|original|download
  def document
    return head :gone unless @publication.live?
    serve_document(@map.all_documents.in_deliverable.find(params[:id]))
  end

  # /livrable/:token/photos/:id/image?size=thumb|large|video
  # A photo marked for the deliverable, itself: a soil point's mark never
  # sends its photos along. Never the original file: its EXIF block stays
  # with the team.
  def photo
    return head :gone unless @publication.live?
    photo = @map.photos.in_deliverable.find(params[:id])
    return head :not_found unless photo.image.attached?
    size = params[:size].presence_in(PHOTO_SIZES) || "large"
    size = "large" if size == "video" && !photo.video?
    target = size == "video" ? photo.player_blob : photo.still(size.to_sym).processed
    expires_in LINK_LIFETIME - 1.minute, private: true
    redirect_to stored_file_url(target, expires_in: LINK_LIFETIME), allow_other_host: true
  rescue ActiveStorage::Error, Vips::Error, ImageProcessing::Error => error
    Rails.logger.warn("[deliverables] no #{params[:size]} for photo #{params[:id]}: #{error.class}: #{error.message}")
    head :not_found
  end

  # /livrable/:token/soil/:id/reports/:report_id: a lab report (PDF).
  def soil_report
    return head :gone unless @publication.live?
    sample = @map.soil_samples.in_deliverable.find(params[:id])
    report = sample.lab_reports.find(params[:report_id])
    expires_in LINK_LIFETIME - 1.minute, private: true
    redirect_to stored_file_url(report, expires_in: LINK_LIFETIME, disposition: :inline), allow_other_host: true
  end

  # POST /livrable/:token/tasks {title, month}: a line of the garden
  # calendar becomes a task of the map's maintenance notebook (« Carnet
  # d'entretien »), given to whoever asked, so they tick it themselves.
  # Only for someone signed in who takes part in the map (the client is a
  # reader of it): an anonymous visitor adds it to their own agenda instead.
  def create_task
    return head(:gone) unless @publication.live?
    return head(:forbidden) unless tasks_access[:canCreate]
    month = params[:month].to_i
    return head(:unprocessable_entity) unless (1..12).cover?(month)
    task = Deliverable::MaintenanceTask.create!(@map, user: Current.user, title: params[:title], month:, notes: params[:notes])
    render json: { task: task.as_json, tasksUrl: map_tasks_path(@map, open: task.id) }, status: :created
  rescue ActiveRecord::RecordInvalid => error
    render json: { error: error.record.errors.full_messages.to_sentence }, status: :unprocessable_entity
  end

  private
    def set_deliverable
      @publication = MapPublication.deliverables.includes(:map).find_by!(token: params[:token])
      @map = @publication.map
    end

    # Whether the person reading may turn calendar lines into tasks, and
    # where those tasks live.
    def tasks_access
      @tasks_access ||= if authenticated? && @map.role_for(Current.user)
        { canCreate: true, tasksUrl: map_tasks_path(@map) }
      else
        { canCreate: false, signedIn: authenticated? }
      end
    end

    # Who made the design: the team's name on a team map, else nobody named.
    def made_by
      @map.organization&.name
    end

    # One visit per browser session, never the map's own people.
    def count_visit
      return if authenticated? && @map.role_for(Current.user)
      seen = Array(session[:seen_publications])
      return if seen.include?(@publication.id)
      session[:seen_publications] = (seen << @publication.id).last(20)
      MapPublication.update_counters(@publication.id, views_count: 1)
    end
end

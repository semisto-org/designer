class MapsController < ApplicationController
  include MapScoped

  before_action :set_map, only: %i[show update destroy]
  before_action :require_editor!, only: :update
  before_action :require_owner!, only: :destroy

  def index
    # A new account first says who it designs for (welcome page), unless it
    # already has maps to open: its place came in with it (a trial kept), or
    # a team or a map was shared with it. The question then waits for its
    # next new map (#new), so « Mes cartes » always opens on those maps.
    return redirect_to welcome_path if request.format.html? && ask_account_kind? && !has_maps_already?

    maps = Map.active.where(id: Current.user.map_memberships.select(:map_id))
      .or(Map.active.where(organization_id: Current.user.organization_memberships.select(:organization_id)))
      .includes(:region, :owner).order(updated_at: :desc)
    maps = maps.to_a
    sketch = MapSketch.new(maps)
    sketches = sketch.as_json
    roles = listed_roles(maps)
    # Pro or Team maps hide the design steps; maps share a few payers, so
    # the plan is asked once per payer.
    pro_plans = {}
    hides_steps = maps.to_h { |m| [ m.id, pro_plans.fetch([ m.organization_id, m.owner_id ]) { pro_plans[[ m.organization_id, m.owner_id ]] = m.hides_design_steps? } ] }
    render inertia: "maps/index", props: {
      # teamId + teams: team maps are listed in a section per team (teams area).
      # sketch: what the card paints of the terrain (MapSketch), with its
      # outline simplified by PostGIS.
      maps: maps.map do |m|
        outline = sketch.outlines[m.id]
        m.as_inertia(Current.user, role: roles[m.id], boundary: outline&.dig(:boundary), bbox: outline&.dig(:bbox), hides_design_steps: hides_steps[m.id])
          .merge(teamId: m.organization_id, sketch: sketches[m.id])
      end,
      # The map I opened last opens large, with its next step (journey);
      # never opened any yet: the map changed last.
      resume: resume_json(maps, hides_steps),
      # Room for a new map among my own maps, and in each of my teams (a team
      # someone pays for has its own room, whatever my own plan).
      canCreate: new_map_spaces.find(nil).can_create?,
      teams: new_map_spaces.all.filter_map { |space| space.team && { id: space.team.id, name: space.team.name, canCreate: space.can_create? } },
      # My archived maps, at the bottom: readable, and brought back when the plan has room.
      archivedMaps: archived_maps_json,
      # Ownership transfers waiting for my answer (transfer area).
      incomingTransfers: MapTransfer.incoming_for(Current.user).map(&:as_incoming_json)
    }
  end

  def new
    if ask_account_kind? && has_maps_already?
      session[:after_welcome] = new_map_path
      return redirect_to welcome_path
    end
    region = Region.europe || Region.default
    render inertia: "maps/new", props: {
      region: region.as_inertia, layers: PhotoArchive.preview_bases(region).map(&:as_inertia),
      # Where the map can go: my own maps or one of my teams, with their room.
      spaces: new_map_spaces.as_json,
      # « Marcher dessus en 3D »: tried by the admins who ask for it (`?hand=stroke`).
      **(Current.user.admin? ? { startInRelief: true } : {})
    }
  end

  def create
    space = new_map_spaces.find(params.dig(:map, :team_id))
    return redirect_to maps_path, alert: t("teams.map.errors.not_member") unless space
    return redirect_to maps_path, alert: t("maps.errors.plan_limit") unless space.can_create?

    map = Current.user.owned_maps.new(map_params.merge(organization: space.team))
    if map.save
      return redirect_to map_relief_path(map, hand: "stroke") if params[:next] == "relief" && Current.user.admin?

      # `next`: what the editor starts with (pick parcels, draw, import).
      redirect_to map_path(map, terrain: params[:next].presence_in(%w[parcels draw import])), notice: t("maps.created")
    else
      redirect_to new_map_path, inertia: { errors: map.errors }
    end
  end

  def show
    since_visit = nil
    if request.format.html? && !impersonating?
      # What the others did since this person's last visit, read before this visit is recorded.
      since_visit = MapChanges.since_visit(@map, Current.user, MapVisit.find_by(user: Current.user, map: @map)&.opened_at)
      MapVisit.record(Current.user, @map)
    end
    render inertia: "maps/show", props: {
      map: @map.as_inertia(Current.user).merge(readOnlyByPlan: @map.read_only_by_plan?, chat: @map.chat_shown_to?(Current.user)),
      sinceVisit: since_visit,
      layers: @map.region.catalogue.enabled.map(&:as_inertia),
      features: @map.features.where.not(status: "rejected").map(&:as_geojson),
      mapEntitlements: map_entitlements.as_json,
      # Project variants (« Projet 1 », « Projet 2 »): the map shows one at a time.
      variants: @map.variants.includes(:created_by).as_json,
      # « Phase en cours » at the top of the rail, on a map without the design steps.
      designPhaseName: @map.current_design_phase_name,
      # Dated drone views, newest first (« Couches », with the base maps),
      # and for editors the ones imported from a file, to follow them.
      aerialViews: @map.aerial_views.ready.map { _1.as_inertia(archive_url: archive_map_aerial_view_path(@map, _1)) },
      aerialImports: %w[owner editor].include?(@role) ? @map.aerial_views.imported.includes(:created_by).map { _1.as_inertia(archive_url: archive_map_aerial_view_path(@map, _1)) } : [],
      # Sketches and plans laid under the drawing (« Fonds de plan »).
      planImages: @map.plan_images.with_attached_image.map(&:as_inertia),
      # The « carnet de route » ends on Claude: already plugged in, or how to.
      aiConnected: Current.user.ai_connected?,
      # The « Offre » view in « Carte ▾ »: for teams and professional accounts only.
      offerBuilder: Offer.shown_to?(@map, Current.user), timeEntries: TimeEntry.tab_for?(@map, Current.user),
      # Just joined from an invitation or the share link: greeted once.
      welcome: welcome_props
    }
  end

  def update
    # Editors shape the map; only its owner renames it.
    return require_owner! if renaming? && @role != "owner"

    if @map.update(map_params)
      respond_to do |format|
        format.json { render json: { map: @map.as_inertia(Current.user) } }
        format.any { redirect_to map_path(@map), notice: t("maps.updated") }
      end
    else
      respond_to do |format|
        format.json { render_errors @map }
        format.any { redirect_to map_path(@map), inertia: { errors: @map.errors } }
      end
    end
  end

  # Archives the map (Maps::ArchivesController does the same, and brings it back).
  def destroy
    @map.archive!
    redirect_to maps_path, notice: t("maps.archived"), status: :see_other
  end

  private
    def welcome_props
      joined = flash[:joined_map]
      return unless joined.is_a?(Hash) && joined["id"] == @map.id && @role != "owner"
      Collab::InvitationWelcome.new(@map, inviter: nil, role: @role, chat: @map.chat_member?(Current.user))
        .as_json.merge(inviterName: joined["inviter"])
    end

    def new_map_spaces = @new_map_spaces ||= Billing::NewMapSpaces.new(Current.user)

    def renaming?
      params[:map].respond_to?(:key?) && params[:map].key?(:name) && params[:map][:name].to_s.strip != @map.name
    end

    # One query for the whole list (see MapsController#index performance).
    def resume_json(maps, hides_steps)
      return nil if maps.empty?
      opened = MapVisit.opened_at_by_map(Current.user, maps.map(&:id))
      map = maps.select { |m| opened[m.id] }.max_by { |m| opened[m.id] } || maps.first
      # A Pro or Team map shows no next task (Map#hides_design_steps?).
      next_action = Journey.new(map).next_action unless hides_steps[map.id]
      { mapId: map.id, next: next_action, openedAt: opened[map.id]&.iso8601 }
    end

    # Map#role_for for a whole list, in two queries instead of two a map.
    def archived_maps_json
      Current.user.owned_maps.where.not(archived_at: nil).includes(organization: :billing_user).order(archived_at: :desc).limit(200).map do |map|
        { id: map.id, name: map.name, archivedAt: map.archived_at.iso8601, teamId: map.organization_id, canRestore: map.unarchivable? }
      end
    end

    def listed_roles(maps)
      user = Current.user
      team_ids = user.organization_memberships.pluck(:organization_id).to_set
      member_roles = user.map_memberships.where(map_id: maps.map(&:id)).pluck(:map_id, :role).to_h
      maps.to_h do |map|
        role = if map.owner_id == user.id then "owner"
        elsif map.organization_id && team_ids.include?(map.organization_id) then "editor"
        else member_roles[map.id]
        end
        [ map.id, role || map.role_for(user) ]
      end
    end

    def map_params
      permitted = params.require(:map).permit(:name, :description, :address, :stage, :zoom, :lock_version, parcels: [])
      if params[:map].key?(:boundary)
        # GeoJSON is free-form: hand the model a plain hash, never nested Parameters
        # (mass assignment would raise UnfilteredParameters on them).
        boundary = params[:map][:boundary]
        permitted[:boundary] = boundary.respond_to?(:to_unsafe_h) ? boundary.to_unsafe_h : boundary
      end
      permitted[:center] = point_from(params[:map][:center]) if params[:map][:center].present?
      permitted
    end

    def point_from(coords)
      lng, lat = Array(coords).map(&:to_f)
      GeoJsonGeometry::FACTORY.point(lng, lat)
    end

    def ask_account_kind? = !Current.user.account_kind_chosen? && !impersonating?

    # Mine (archived ones too), shared with me, or my teams' maps.
    def has_maps_already? = Current.user.owned_maps.exists? || Current.user.openable_maps.exists?
end

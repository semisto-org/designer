# A "carte": one terrain, its survey, its design and everything learned
# about it. Owned by one user (counts against their plan), shared with any
# number of editors and viewers.
class Map < ApplicationRecord
  # The project sheet changed (page, phone, private link, AI draft accepted):
  # its open pages read it again (MapActivity, scope project).
  after_update_commit if: :saved_change_to_project? do
    MapActivity.announce(self, scope: :project, type: "project_sheet", action: "update", id:)
  end
  # The budget set by hand, or the time shared with the client: « Temps et
  # dépenses » reads itself again.
  after_update_commit if: -> { saved_change_to_budget_overrides? || saved_change_to_time_shared_with_client? } do
    MapActivity.announce(self, scope: :time, type: "map", action: "update", id:)
  end

  include GeoJsonGeometry
  include Commentable
  include HasTerrain
  include MapPlanting
  include MapBoard
  include MapPlaceOwners

  STAGES = %w[observe map design plant].freeze

  # The name a place gives a map: « Le terrain de Purnode », « Le terrain
  # d'Yvoir », or « Mon terrain » without an address. The town is the last
  # part of the address, without its postcode.
  def self.name_for_address(address)
    town = address.to_s.split(",").last.to_s.sub(/\A\s*(?:[A-Z]{1,2}-?)?\d{4,5}\s*/, "").strip
    return I18n.t("trials.map_name") if town.blank?
    I18n.t(town.match?(/\A[aeiouyàâéèêëîïôûüAEIOUYÀÂÉÈÊËÎÏÔÛÜ]/) ? "trials.map_name_elided" : "trials.map_name_in", town:)
  end

  # The nightly risk e-mail is gone (Risks::Checkup): to be dropped by a later migration.
  self.ignored_columns += %w[risk_keys risks_checked_at]

  belongs_to :owner, class_name: "User"
  belongs_to :organization, optional: true
  belongs_to :region
  belongs_to :agent_enabled_by, class_name: "User", optional: true
  has_many :memberships, class_name: "MapMembership", dependent: :destroy
  has_many :visits, class_name: "MapVisit", dependent: :delete_all
  has_many :members, through: :memberships, source: :user
  has_many :invitations, class_name: "MapInvitation", dependent: :destroy
  has_many :features, class_name: "MapFeature", dependent: :destroy
  # Variants of the project (MapVariant); one is retained.
  has_many :variants, -> { ordered }, class_name: "MapVariant", dependent: :delete_all, inverse_of: :map
  # Design phases put away (« Esquisse », « Avant-projet »…), each a frozen copy of the project (MapPhase).
  has_many :phases, -> { ordered }, class_name: "MapPhase", dependent: :delete_all, inverse_of: :map
  has_many :trashed_features, -> { trashed }, class_name: "MapFeature", dependent: :destroy
  has_many :feature_update_drafts, dependent: :delete_all
  has_many :project_sheet_drafts, -> { ordered }, dependent: :delete_all, inverse_of: :map
  # The team's (or the pro's) own notes on the sheet, never shown to the client (ProjectSheetNote).
  has_many :project_sheet_notes, dependent: :delete_all
  has_many :water_sources, -> { ordered }, dependent: :delete_all, inverse_of: :map
  has_many :plan_images, -> { ordered }, dependent: :destroy, inverse_of: :map
  has_many :sketch_layers, -> { ordered }, dependent: :delete_all, inverse_of: :map
  has_one :share_link, class_name: "MapShareLink", dependent: :destroy
  # The private link to the project sheet, for the people behind the project.
  has_one :project_sheet_link, dependent: :destroy
  has_one :publication, -> { where(kind: "public") }, class_name: "MapPublication", dependent: :destroy
  # The client deliverable (« Livrable client »): the plan and the files the
  # team marks for it, at a private link (Pro and Team plans).
  has_one :deliverable, -> { where(kind: "deliverable") }, class_name: "MapPublication", dependent: :destroy
  has_one :offline_site, class_name: "MapOfflineSite", dependent: :destroy
  # Every comment of the map, whatever it hangs on (`comments` is the map's own thread).
  has_many :discussion_comments, class_name: "Comment", dependent: :destroy
  # « Avec le client »: the conversation with the people the project is for.
  has_one :client_channel, dependent: :destroy
  # « La balade »: the stops composed in 3D for the clients, and what they open.
  has_one :client_walk, dependent: :destroy
  has_many :service_requests, dependent: :destroy
  has_many :drone_missions, dependent: :restrict_with_error
  has_one :financial_plan, dependent: :destroy
  has_one :offer, dependent: :destroy
  has_many :implementation_phases, -> { ordered }, dependent: :delete_all, inverse_of: :map
  has_many :presentations, -> { ordered }, class_name: "MapPresentation", dependent: :delete_all, inverse_of: :map
  # The framed views of its « Jeu de plans » (PDF at scale, several sheets).
  has_many :print_views, -> { ordered }, class_name: "MapPrintView", dependent: :delete_all, inverse_of: :map
  # Dated aerial views (« Vues drone ») set up by Semisto, newest first.
  has_many :aerial_views, -> { newest_first }, dependent: :destroy, inverse_of: :map
  # The project's to-do lists (« Tâches »), see TaskList::Defaults.
  has_many :task_lists, -> { ordered }, dependent: :delete_all, inverse_of: :map
  has_many :tasks, dependent: :delete_all, inverse_of: :map
  has_many :time_entries, dependent: :delete_all
  has_many :project_expenses, dependent: :destroy
  has_many :project_invoices, dependent: :destroy
  has_many :site_visits, -> { chronological }, dependent: :delete_all, inverse_of: :map
  has_many :interventions, -> { chronological }, class_name: "MapIntervention", dependent: :delete_all, inverse_of: :map
  has_many :frost_alerts, dependent: :delete_all
  # « J'ai vu » on the risks of the map (Risks::Checkup).
  has_many :risk_checks, class_name: "MapRiskCheck", dependent: :delete_all, inverse_of: :map

  # Ownership transfer proposals (« Transférer la carte »), kept as history.
  has_many :transfers, class_name: "MapTransfer", dependent: :delete_all

  normalizes :name, with: ->(name) { name.strip }
  # A new map needs no name typed: its place gives one (« Le terrain de Purnode »).
  before_validation -> { self.name = self.class.name_for_address(address) }, on: :create, if: -> { name.blank? }
  validates :name, presence: true
  validates :stage, inclusion: { in: STAGES }

  # The region follows the terrain's place: picked at creation, and again
  # while the map only has the pan-European base ("europe") and its place
  # changes. A map never leaves a real region on its own.
  before_validation :locate_region, if: -> { region.nil? || (region.europe? && (center_changed? || boundary_changed?)) }
  validate :project_matches_schema, if: :will_save_change_to_project?

  # Photos and soil (understand cycle)
  has_many :photos, class_name: "MapPhoto", dependent: :destroy
  has_many :photo_sketches, dependent: :destroy
  has_many :photo_renderings, dependent: :destroy
  has_many :photo_albums, dependent: :destroy
  # The library, and every document of the map: those joined to a message of
  # the discussion stay out of the library until someone adds them there.
  has_many :all_documents, class_name: "MapDocument", dependent: :destroy
  has_many :documents, -> { where(in_library: true) }, class_name: "MapDocument"
  has_many :soil_samples, dependent: :destroy
  has_many :bioindicator_observations, dependent: :destroy

  scope :active, -> { where(archived_at: nil) }

  # The colleague was switched on for this map within its team: leaving the
  # team switches her off.
  before_save -> { self.agent_enabled_at = self.agent_enabled_by_id = nil }, if: -> { will_save_change_to_organization_id? && !new_record? }
  after_create :add_owner_membership
  after_save :refresh_area, if: :saved_change_to_boundary?
  # « Premières heures » (admin): when the place first got its outline. Its
  # plan's first print is noted by Maps::PrintsController.
  before_save -> { self.outlined_at ||= Time.current }, if: -> { boundary.present? && will_save_change_to_boundary? }

  # Everything added on a map touches it (`belongs_to :map, touch: true`,
  # `map.touch`) to date its last change. That is no edit of the map itself, so
  # it neither checks nor bumps lock_version: otherwise a feature saved against
  # an in-memory map that another request had touched failed with a 409, and
  # renaming the map after drawing on it did too (SEMISTO-DESIGNER-11).
  def touch(*, **)
    @touching = true
    super
  ensure
    @touching = false
  end

  def locking_enabled? = !@touching && super

  # The design phase in progress (« Esquisse »…), before it is put away (MapPhase).
  def current_design_phase_name
    design_phase_name.presence || I18n.t("design_phases.default_name", number: (phases.maximum(:number) || 0) + 1)
  end

  # The design steps (Observer → Planter) and the next task guide people
  # designing their own place (free and Home plans). A map that a Pro or
  # Team plan covers is a professional's project: no steps nor next task,
  # whoever looks at it (Michael, 2026-12-14). The plan actually paid for
  # decides, not the open beta (billing off), where everyone keeps the steps.
  def hides_design_steps?
    Entitlements::PLANS.fetch(Entitlements.for_map(self).plan)[:offers]
  end

  def role_for(user)
    return nil unless user
    return "owner" if owner_id == user.id
    return "editor" if organization_id && user.organization_memberships.exists?(organization_id:)
    memberships.find_by(user:)&.role || support_role_for(user)
  end

  # The project sheet, read leniently (invalid stored values are dropped).
  def project_sheet = ProjectSheet.parse(project, strict: false)

  def viewable_by?(user) = role_for(user).present?

  # The map's live discussion (« Discussion de la carte », the comments on
  # the map itself): its owner, editors and team, plus the viewers the owner
  # let in one by one (`chat_access` on their membership). Support roles
  # (a drone pilot, Semisto answering a request) stay out of it.
  def chat_member?(user)
    case role_for(user)
    when "owner", "editor" then true
    when "viewer" then memberships.where(user:, chat_access: true).exists?
    else false
    end
  end

  # Written in: the discussion comes with the paid plans (Michael,
  # 2026-12-24). A free map has none, but whoever is invited on a paid map
  # talks there without paying: the map's payer decides, as for the rest.
  def chat_open? = Entitlements.for_map(self).discussion?

  # Shown to `user`: open, or closed with something to read back (a plan that
  # ended takes no message away).
  def chat_shown_to?(user)
    chat_member?(user) && (chat_open? || chat_messages.visible.exists?)
  end

  def chat_messages = comments

  # Everyone in the map's discussion (see #chat_member?).
  def chat_participants
    in_chat = memberships.where(role: %w[owner editor]).or(memberships.where(chat_access: true)).select(:user_id)
    scope = User.where(id: in_chat)
    scope = scope.or(User.where(id: OrganizationMembership.where(organization_id:).select(:user_id))) if organization_id
    scope
  end

  # Who the discussion's e-mails reach without asking (the digest; a mention
  # reaches whoever it names). Its members, except that on a team map whose
  # project team is set (« l'équipe du projet », MapBoard#crew) the rest of
  # the team only reads along: they turn the digest on with the bell
  # (CommentSubscription.subscribed?). Michael, 2026-11-03.
  def chat_audience
    return chat_participants unless organization_id && assignments.exists?
    direct = memberships.where(role: %w[owner editor]).or(memberships.where(chat_access: true)).select(:user_id)
    concerned = User.where(id: direct).or(User.where(id: owner_id)).or(User.where(id: assignments.select(:user_id)))
    chat_participants.where(id: concerned.select(:id))
  end

  def chat_audience?(user) = user.present? && chat_audience.exists?(id: user.id)

  # « Collègue IA »: the team's colleague (TeamAgent) when a team admin
  # switched her on for this map. Off by default, map by map, and shown to
  # everyone on the map.
  def agent_enabled? = organization_id.present? && agent_enabled_at.present?

  def colleague
    organization.colleague if agent_enabled? && !archived?
  end

  # Only a member of the map's team asks the colleague anything.
  def colleague_for(user)
    agent = colleague
    agent if agent && user && organization.member?(user)
  end

  def editable_by?(user) = %w[owner editor].include?(role_for(user))
  def manageable_by?(user) = role_for(user) == "owner"

  # An archived map stays readable, exportable and commentable, never
  # editable, and does not count against the plan's active maps.
  def archived? = archived_at.present?

  # Archiving frees a place among the payer's active maps; bringing a map
  # back needs one.
  def archive!
    update!(archived_at: Time.current) unless archived?
  end

  def unarchivable? = archived? && Billing::Scope.for_map(self).can_create_map?

  def unarchive!
    update!(archived_at: nil) if archived?
  end

  # After a plan ends, the payer's maps beyond the plan's limit stay readable
  # (view, export, comment) but cannot be edited: the oldest maps keep the
  # allowance, up to max_maps. Nothing is ever deleted. Never true while
  # billing is disabled (closed beta). The own maps of someone who pays for a
  # team count apart, under the free plan (Billing::Scope).
  def read_only_by_plan?
    return false unless Billing.enabled? && archived_at.nil?
    Billing::Scope.for_map(self).editable_map_ids.exclude?(id)
  end

  # The logo printed at the top of the map's documents: its team's, else its
  # owner's when the owner has a pro account, else none (a neutral header).
  def letterhead
    holder = [ organization, (owner if owner.professional?) ].compact.find { _1.logo.attached? }
    holder && { logoUrl: holder.logo_url, name: holder.is_a?(Organization) ? holder.name : owner.display_name }
  end

  # Who pays for this map: the team's billing user for a map of a team that
  # has one (« Forfait de l'équipe »), else its owner (whose plan applies,
  # unless they pay for a team: Billing::Scope).
  def billing_user
    organization&.billing_user || owner
  end

  def editors_count
    memberships.where(role: "editor").count
  end

  # Everyone who can open the map: members, plus the team's members when the
  # map belongs to an organization (they edit without a membership of their own).
  def participants
    scope = User.where(id: memberships.select(:user_id))
    scope = scope.or(User.where(id: OrganizationMembership.where(organization_id:).select(:user_id))) if organization_id
    scope
  end

  # The addresses invited to the map or to its team who do not take part in
  # it yet: tasks can already be given to them (Task#invitee_email).
  def invitee_emails
    emails = invitations.pending.pluck(:email_address)
    emails += OrganizationInvitation.pending.where(organization_id:).pluck(:email_address) if organization_id
    emails = emails.map(&:downcase).uniq
    emails - participants.where(email_address: emails).pluck(:email_address).map(&:downcase)
  end

  # Gives `user` the role through an invitation or a share link. Never
  # downgrades.
  def grant_access!(user, role, invited_by: nil, chat_access: false)
    current = role_for(user)
    if current == "owner" || current == "editor" || current == role
      membership = memberships.find_by(user:)
      membership.update!(chat_access: true) if chat_access && membership && !membership.chat_access
      return membership
    end

    membership = memberships.find_or_initialize_by(user:)
    membership.role = role
    membership.invited_by ||= invited_by
    membership.chat_access ||= chat_access
    membership.save!
    membership
  end

  def comment_map = self
  def comment_title = name

  def boundary=(value)
    value = self.class.parse_geojson(value) if value.is_a?(Hash) || value.is_a?(String) || value.respond_to?(:to_unsafe_h)
    value = GeoJsonGeometry::FACTORY.multi_polygon([ value ]) if value.respond_to?(:geometry_type) && value.geometry_type == RGeo::Feature::Polygon
    super(value)
  end

  def bbox
    return nil unless boundary
    box = RGeo::Cartesian::BoundingBox.create_from_geometry(boundary)
    [ box.min_x, box.min_y, box.max_x, box.max_y ]
  end

  # A list passes what it read for all its maps at once (MapSketch#outlines):
  # parsing a detailed outline here costs about 10 ms a map.
  def as_inertia(user = nil, role: role_for(user), boundary: geometry_geojson(:boundary), bbox: self.bbox, hides_design_steps: hides_design_steps?)
    {
      id:, name:, description:, address:, stage:, parcels:,
      areaM2: area_m2,
      boundary:,
      center: center && [ center.x, center.y ],
      zoom:, bbox:,
      region: region.as_inertia,
      role:,
      # A Pro or Team map: no design steps nor next task (#hides_design_steps?).
      hidesDesignSteps: hides_design_steps,
      # The views show « Formulaires » for a team's maps only.
      teamId: organization_id,
      ownerName: owner.display_name,
      archived: archived?,
      # The land « on arrival » of the editor's time strip.
      createdAt: created_at&.iso8601,
      # « Ta première heure »: nil until « Voici ton lieu » has been read.
      firstHourStartedAt: first_hour_started_at&.iso8601,
      updatedAt: updated_at.iso8601,
      lockVersion: lock_version
    }
  end

  private
    def locate_region
      point = (boundary.centroid if boundary && !boundary.empty?) || center
      self.region = point ? Region.for_point(point.x, point.y) : (region || Region.europe || Region.default)
    end

    # Semisto staff can read a map while a request sent from it is open: the
    # owner consented to that when sending it (see ServiceRequest).
    # Semisto staff answering a request, and the pilot of an open drone
    # mission, read the map.
    def support_role_for(user)
      return "viewer" if user.admin? && service_requests.pending.where(contact_consent: true).exists?
      "viewer" if drone_missions.open.for_pilot_user(user).exists?
    end

    def project_matches_schema
      sheet = ProjectSheet.parse(project)
      errors.add(:project, :invalid_sheet, fields: sheet.errors.keys.to_sentence) unless sheet.valid?
    end

    def add_owner_membership
      memberships.find_or_create_by!(user: owner) { |m| m.role = "owner" }
    end

    def refresh_area
      area = boundary && self.class.connection.select_value(
        "SELECT ST_Area(boundary::geography) FROM maps WHERE id = $1", "area", [ id ]
      )
      centroid = boundary && boundary.centroid
      update_columns(area_m2: area&.to_f&.round(1), center: centroid || center)
    end
end

class User < ApplicationRecord
  include Billable
  include AiTrial
  include HeicAttachment
  include HasLogo
  include HasDocumentTheme
  include SessionReplayConsent

  AVATAR_MAX_BYTES = 10.megabytes
  AVATAR_TYPES = %w[image/jpeg image/png image/webp].freeze
  AVATAR_SIZE = 256

  has_many :sessions, dependent: :destroy
  # The public map that brought this account (a visit, or « Et chez toi ? » from it).
  belongs_to :source_publication, class_name: "MapPublication", optional: true, inverse_of: :sourced_users
  has_many :organization_memberships, dependent: :destroy
  has_many :organizations, through: :organization_memberships
  # Teams this person would like to join as an intern (« Stagiaires »); one
  # imported under their address becomes theirs when the account is made.
  has_many :internship_candidacies, dependent: :destroy
  after_create_commit { InternshipCandidacy.claim!(self) }
  has_many :map_memberships, dependent: :destroy
  has_many :map_visits, dependent: :delete_all
  has_many :time_entries, dependent: :delete_all
  has_many :project_expenses, dependent: :nullify
  has_many :maps, through: :map_memberships
  has_many :comments, foreign_key: :author_id, inverse_of: :author, dependent: :restrict_with_error
  has_many :team_messages, foreign_key: :author_id, inverse_of: :author, dependent: :restrict_with_error
  has_many :client_messages, foreign_key: :author_id, inverse_of: :author, dependent: :restrict_with_error
  has_many :team_channel_members, dependent: :delete_all
  has_many :comment_subscriptions, dependent: :destroy
  has_many :comment_reads, dependent: :destroy
  has_many :push_devices, dependent: :delete_all
  has_many :frost_alerts, dependent: :delete_all
  has_many :map_risk_checks, dependent: :nullify
  has_many :applauses, dependent: :destroy
  has_many :release_note_likes, dependent: :delete_all
  has_many :service_requests, dependent: :destroy
  # The directory of drone pilots: my pilot profile, and the missions I booked.
  has_one :drone_pilot, dependent: :restrict_with_error
  has_many :drone_missions, foreign_key: :client_id, inverse_of: :client, dependent: :restrict_with_error
  # Asked of other gardeners' places (« Multiplication »).
  has_many :propagation_requests, foreign_key: :requester_id, inverse_of: :requester, dependent: :delete_all
  has_many :owned_maps, class_name: "Map", foreign_key: :owner_id, inverse_of: :owner, dependent: :restrict_with_error
  has_many :offer_templates, as: :owner, dependent: :destroy
  has_one :request_form, as: :owner, dependent: :destroy
  # « Un retour ? » (FeedbacksController).
  has_many :feedbacks, dependent: :delete_all

  # A picture chosen in « Mon compte »; it wins over the Google one.
  has_one_attached :avatar do |attachable|
    attachable.variant :thumb, resize_to_fill: [ AVATAR_SIZE, AVATAR_SIZE ], format: :jpeg, saver: { strip: true, quality: 85 }
  end
  converts_heic :avatar
  validate :avatar_is_acceptable

  normalizes :email_address, with: ->(e) { e.strip.downcase }
  validates :email_address, presence: true, uniqueness: true, format: { with: URI::MailTo::EMAIL_REGEXP }

  # Optional: most people sign in with a link, a code or Google.
  has_secure_password validations: false
  validates :password, length: { minimum: 10, maximum: 72 }, confirmation: true, allow_nil: true

  # Who the person designs for (welcome page, « Mon compte »). Null until chosen.
  ACCOUNT_KINDS = %w[individual professional].freeze
  validates :account_kind, inclusion: { in: ACCOUNT_KINDS }, allow_nil: true
  # The interface language (Localized): a new account takes the one it signed up in.
  attribute :locale, :string, default: -> { I18n.locale.to_s }
  validates :locale, inclusion: { in: ->(_) { I18n.available_locales.map(&:to_s) } }
  # A professional's VAT (BCE) number, for correct invoices; stored as BE0123456789.
  normalizes :vat_number, with: ->(number) { Billing::VatNumber.normalize(number) || number.to_s.strip.presence }
  validate :vat_number_recognised

  SIGN_IN_TTL = 20.minutes
  SIGN_IN_CODE_MAX_ATTEMPTS = 5

  # The magic link: a signed token, valid 20 minutes, invalidated as soon as
  # the user signs in (last_signed_in_at changes).
  generates_token_for :magic_link, expires_in: SIGN_IN_TTL do
    last_signed_in_at
  end

  # The six-digit code sent with the magic link, to sign in on a device that
  # cannot open the e-mail. Only its digest is kept; a new one replaces the
  # previous one. Returns the code, to put in the e-mail.
  def issue_sign_in_code!
    code = format("%06d", SecureRandom.random_number(1_000_000))
    update!(sign_in_code_digest: sign_in_code_digest_for(code), sign_in_code_sent_at: Time.current, sign_in_code_attempts: 0)
    code
  end

  # True once for the right code within 20 minutes. Each wrong guess counts;
  # after five, the code is dropped and a new one must be asked for.
  def sign_in_code_matches?(code)
    return false if sign_in_code_digest.blank? || sign_in_code_sent_at.nil? || sign_in_code_sent_at < SIGN_IN_TTL.ago

    if ActiveSupport::SecurityUtils.secure_compare(sign_in_code_digest, sign_in_code_digest_for(code.to_s.gsub(/\D/, "")))
      true
    else
      attempts = sign_in_code_attempts + 1
      update_columns(sign_in_code_attempts: attempts, **(attempts >= SIGN_IN_CODE_MAX_ATTEMPTS ? { sign_in_code_digest: nil } : {}))
      false
    end
  end

  # Every way in ends here: the link and the code stop working.
  def signed_in!
    update!(last_signed_in_at: Time.current, last_active_at: Time.current, sign_in_code_digest: nil, sign_in_code_sent_at: nil, sign_in_code_attempts: 0)
  end

  def password? = password_digest.present?

  # When the person last used Terranova: a page, the phone app, the MCP or
  # the API (« Dernière activité » on a team's page). Written at most every
  # few minutes, so a busy session costs one UPDATE now and then.
  ACTIVE_EVERY = 5.minutes

  def active!(at = Time.current)
    return if last_active_at && last_active_at > at - ACTIVE_EVERY
    update_column(:last_active_at, at)
  end

  def professional? = account_kind == "professional"
  def account_kind_chosen? = account_kind.present?

  def self.from_google(auth)
    info = auth.info
    user = find_by(google_uid: auth.uid) || find_or_initialize_by(email_address: info.email.to_s.downcase)
    user.google_uid ||= auth.uid
    user.name = info.name if user.name.blank?
    user.avatar_url = info.image if info.image.present?
    user.save!
    user
  end

  # Apple sends the name only on the very first sign-in, and the e-mail may be
  # a private relay address (…@privaterelay.appleid.com) that forwards mail.
  def self.from_apple(auth)
    info = auth.info
    user = find_by(apple_uid: auth.uid) || find_or_initialize_by(email_address: info.email.to_s.downcase)
    user.apple_uid ||= auth.uid
    user.name = info.name if user.name.blank? && info.name.present?
    user.save!
    user
  end

  # The uploaded picture (served by AvatarsController), else Google's.
  def avatar_url
    return super unless avatar.attached? && avatar.blob.persisted?
    Rails.application.routes.url_helpers.avatar_path(avatar.blob.signed_id)
  end

  def display_name
    name.presence || email_address.split("@").first
  end

  # Active maps the person can open: theirs, the ones shared with them and
  # their teams' maps (as on « Mes cartes »).
  def openable_maps
    Map.active.where(id: map_memberships.select(:map_id))
       .or(Map.active.where(organization_id: organization_memberships.select(:organization_id)))
  end

  # Accepts or merges the species people propose to the plant catalogue.
  def can_review_catalogue? = admin? || catalogue_reviewer?

  def entitlements
    @entitlements ||= Entitlements.for(self)
  end

  # Has plugged an assistant on their maps (an authorized OAuth app or a
  # personal access token still valid).
  def ai_connected?
    OauthAccessToken.live.where(user: self).exists? || ApiToken.active.where(user: self).exists?
  end

  def as_inertia
    # teamsCount: the "Équipes" link shows in the main nav once you are in a team.
    # newRequests: the "Demandes" link shows once one of my accounts has a
    # request form, with a dot while requests wait for a first call.
    { id:, name: display_name, email: email_address, avatarUrl: avatar_url, admin:, teamsCount: organization_memberships.count,
      tourSeen: tour_seen_at.present?, accountKind: account_kind, newRequests: new_requests_count,
      catalogueReviewer: can_review_catalogue?, propagation: propagation_summary, droneMissions: drone_missions_summary,
      # « Mes heures » in the avatar menu: for professionals, team members and whoever noted time.
      timeEntries: professional? || organization_memberships.exists? || time_entries.exists?,
      # « Situation financière »: a professional's projects, or a team's.
      financialOverview: professional? || organization_memberships.exists?,
      territories: territories_access?,
      # « Messages » in the My Bar.
      messages: Collab::Rooms.available_to?(self),
      # … which My Semisto keeps for a hub's member.
      messagesUrl: Collab::Rooms.elsewhere_for(self) }
  end

  # The « Territoires » link shows once one of my teams was granted the
  # module, or still holds territories after it was taken back.
  def territories_access?
    teams = Organization.where(id: organization_memberships.select(:organization_id))
    teams.where.not(territory_module_granted_at: nil).or(teams.where(id: Territory.select(:organization_id))).exists?
  end

  # The « Missions drone » link shows once I booked a mission or I am a
  # pilot, with a dot while a mission waits for my answer; nil otherwise.
  def drone_missions_summary
    pilot = drone_pilot
    return nil unless pilot || drone_missions.exists?
    { waiting: pilot ? pilot.missions.where(status: "requested").count : 0 }
  end

  # The « Multiplication » link shows once I own a place or asked one, with a
  # dot while requests to my places wait for an answer; nil otherwise.
  def propagation_summary
    owns = map_memberships.where(place_owner: true).exists?
    return nil unless owns || propagation_requests.exists?
    { waiting: owns ? PropagationRequest.received_by(self).pending.count : 0 }
  end

  # Requests not called yet on the forms I read; nil without any form.
  def new_requests_count
    forms = RequestForm.where(owner: self).or(RequestForm.where(owner_type: "Organization", owner_id: organization_memberships.select(:organization_id)))
    return nil unless forms.exists?
    ProjectRequest.where(request_form: forms, status: "new").count
  end

  private
    def vat_number_recognised
      return if vat_number.blank? || Billing::VatNumber.normalize(vat_number) == vat_number
      errors.add(:vat_number, :invalid, message: I18n.t("billing.vat_number.invalid"))
    end

    def avatar_is_acceptable
      return unless avatar.attached?
      blob = avatar.blob
      errors.add(:avatar, I18n.t("account.avatar.errors.type")) unless AVATAR_TYPES.include?(blob.content_type)
      errors.add(:avatar, I18n.t("account.avatar.errors.size", max: AVATAR_MAX_BYTES / 1.megabyte)) if blob.byte_size > AVATAR_MAX_BYTES
    end

    def sign_in_code_digest_for(code)
      key = Rails.application.key_generator.generate_key("sign_in_code")
      OpenSSL::HMAC.hexdigest("SHA256", key, "#{id}:#{code}")
    end
end

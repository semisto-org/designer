# One entry of a territory's dossier. `kind` says what it is:
#
# - actor:       someone already at work on the territory (erosion unit, river
#                contract, municipal officer, farmer). Met first, before any
#                research, so the notebook builds on their work.
# - source:      a document found (by a person or their AI): link, author,
#                date, summary, excerpts, rights, and a copy of the file when
#                its rights allow it.
# - expectation: what the territory already asked for in its own documents,
#                with the sources it comes from.
# - basin:       a sub-basin (« sous-bassin versant »), the unit of design:
#                the commune decides, the sub-basin is where water is read
#                from upstream to downstream. Its `order` runs from the most
#                upstream (1) down; its outline is optional. Markers and
#                leads point to theirs with `basin_id`.
# - marker:      a dated, locatable fact (a flood in a street, a pond filled
#                in) with its level of proof: computed, seen on site,
#                confirmed by a witness or in the rain. A computed flow line
#                that meets a told flood is a « concordance à vérifier »,
#                never a proof.
# - lead:        a layout lead (« piste d'aménagement »): rank (soil
#                practices first, then slowing water upstream, then
#                structures), theme (water or the food tree), land type,
#                order of magnitude only, the farmer's answer, its keeper
#                and the decision taken on it.
# - request:     a document or a piece of information still to obtain
#                (a GISER opinion, the river contract's inventory), from
#                whom, and where it stands: to ask, asked, received, refused.
#
# Every claim about the land (an expectation, a sub-basin, a marker, a lead)
# carries how far it was checked (`verification`, Michael 2026-11-16): seen
# at the desk only (« vu au bureau », the default: most teams do not know the
# commune they read), confirmed by an actor of the dossier (who, when), or
# seen on site (by whom, when). `confirm_with_id` names the actor to ask next;
# the « à confirmer avec » sheet groups those by actor for a meeting
# (TerritoryConfirmations). A lead reaches the public notebook only once
# confirmed or seen. A marker's older `proof` and a lead's `seen_on_site`
# follow the level both ways, so nothing written before is lost.
#
# Like map features, an AI proposes items as drafts with a rationale (MCP
# propose_territory_items); a person accepts or rejects them one by one. A
# change to a kept entry, or its removal, is proposed the same way
# (TerritoryItemUpdate) and reviewed field by field.
class TerritoryItem < ApplicationRecord
  include GeoJsonGeometry

  KINDS = %w[actor source expectation basin marker lead request].freeze
  STATUSES = %w[draft active rejected].freeze
  SOURCES = %w[human ai].freeze
  TITLE_MAX_LENGTH = 200
  BODY_MAX_LENGTH = 20_000
  MAX_FILE_BYTES = 30.megabytes

  PROOFS = %w[computed seen confirmed].freeze
  MARKER_KINDS = %w[flood mudflow erosion lost_pond lost_hedge spring other].freeze
  SOURCE_KINDS = %w[plan council press map study call other].freeze
  RIGHTS = %w[open restricted unknown].freeze
  RANKS = %w[soil slow structure].freeze
  THEMES = %w[water tree].freeze
  LANDS = %w[public agricultural private unknown].freeze
  FARMER_ANSWERS = %w[yes no thinking].freeze
  DECISIONS = %w[retained postponed dismissed].freeze
  REQUEST_KINDS = %w[document info].freeze
  REQUEST_STATES = %w[to_ask asked received refused].freeze
  # How exact a marker's date is: « l'été 2025 » is a season, not a day.
  # occurred_on then holds the first day of the period.
  PRECISIONS = %w[day month season year].freeze
  SEASON_STARTS = { "spring" => "03-21", "summer" => "06-21", "autumn" => "09-21", "winter" => "12-21" }.freeze
  # « vu au bureau », « confirmé par un acteur », « vu sur place ».
  VERIFICATIONS = %w[desk actor site].freeze
  VERIFIABLE_KINDS = %w[expectation basin marker lead].freeze
  # Where to act first, sub-basin by sub-basin (Michael, 2026-11-30): set by
  # the team (or proposed by its AI, with the reason); without it, the
  # notebook derives it from the dated damage told there (TerritoryNotebook).
  PRIORITIES = %w[high medium low].freeze
  # Markers that tell damage (water or mud where people live or farm).
  DAMAGE_KINDS = %w[flood mudflow erosion].freeze
  # What a lead builds or plants once it becomes a work (« ouvrage », Michael
  # 2026-11-30: a plan a collège can send to implementation), by family:
  # trees first, then what slows water, then what keeps the soil.
  WORK_FAMILIES = {
    "tree" => %w[hedge tree_line orchard grove riparian food_forest],
    "water" => %w[fascine swale pond],
    "soil" => %w[grass_strip soil_practice],
    "other" => %w[other]
  }.freeze
  WORK_KINDS = WORK_FAMILIES.values.flatten.freeze
  VERIFICATION_SCHEMA = {
    "verification" => VERIFICATIONS, "verified_by_id" => :integer, "verified_by" => :string, "verified_on" => :date,
    "confirm_with_id" => :integer, "confirm_question" => :string
  }.freeze
  # A marker's proof says the same thing in its own words.
  PROOF_OF_LEVEL = { "desk" => "computed", "actor" => "confirmed", "site" => "seen" }.freeze
  EXCERPTS_MAX = 20
  EXCERPT_MAX_LENGTH = 1500

  # The keys each kind keeps in `properties`, with their type. Anything else
  # is dropped, so neither a form nor an AI can stuff the column.
  SCHEMA = {
    "actor" => { "organization" => :string, "function" => :string, "met_on" => :date, "contact" => :string },
    "source" => { "url" => :url, "author" => :string, "published_on" => :string, "excerpts" => :texts,
                  "rights" => RIGHTS, "source_kind" => SOURCE_KINDS },
    "expectation" => { "year" => :integer, "source_ids" => :ids, "validated" => :boolean, **VERIFICATION_SCHEMA },
    "basin" => { "order" => :integer, "outlet" => :string, "priority" => PRIORITIES, "priority_reason" => :string, "paris_sector_ids" => :codes, "area_km2" => :number, **VERIFICATION_SCHEMA },
    "marker" => { "basin_id" => :integer, "occurred_on" => :string, "occurred_precision" => PRECISIONS, "proof" => PROOFS,
                  "marker_kind" => MARKER_KINDS, "source_ids" => :ids, **VERIFICATION_SCHEMA },
    "lead" => {
      "basin_id" => :integer, "rank" => RANKS, "theme" => THEMES, "land" => LANDS, "magnitude" => :string,
      "expectation_ids" => :ids, "seen_on_site" => :boolean, "seen_on" => :date,
      "farmer" => { "contacted_on" => :date, "answer" => FARMER_ANSWERS, "note" => :string },
      "keeper" => { "role" => :string, "gestures" => :string, "hours_per_year" => :integer, "agreement" => :string, "lifespan_years" => :integer },
      "decision" => { "status" => DECISIONS, "reason" => :string, "decided_on" => :date },
      "first_step" => :integer, "this_winter" => :boolean, "map_id" => :integer,
      # The work itself: what it is, how much (a length or an area left
      # empty is measured on its outline), which species, when, and who
      # could fund it. No amount per work (Michael, 2026-11-30): only the
      # next step's budget is priced.
      "work_kind" => WORK_KINDS,
      "quantities" => { "length_m" => :number, "area_m2" => :number, "trees" => :integer, "shrubs" => :integer, "volume_m3" => :number },
      "species" => :texts,
      "timing" => :string, "funding" => :string,
      **VERIFICATION_SCHEMA
    },
    "request" => {
      "request_kind" => REQUEST_KINDS, "from" => :string, "actor_id" => :integer, "state" => REQUEST_STATES,
      "asked_on" => :date, "received_on" => :date, "source_id" => :integer
    }
  }.freeze
  # The keys that point to another entry of the same territory, and the kind
  # that entry must be.
  REFERENCES = { "basin_id" => "basin", "actor_id" => "actor", "source_id" => "source",
                 "verified_by_id" => "actor", "confirm_with_id" => "actor" }.freeze
  REFERENCE_LISTS = { "source_ids" => "source", "expectation_ids" => "expectation" }.freeze
  STRING_MAX = 500

  belongs_to :territory, touch: true
  belongs_to :created_by, class_name: "User", optional: true
  belongs_to :decided_by, class_name: "User", optional: true
  has_one_attached :file
  has_many :updates, class_name: "TerritoryItemUpdate"
  has_one :pending_update, -> { where(status: "pending") }, class_name: "TerritoryItemUpdate"

  validates :kind, inclusion: { in: KINDS }
  validates :status, inclusion: { in: STATUSES }
  validates :source, inclusion: { in: SOURCES }
  validates :title, presence: true, length: { maximum: TITLE_MAX_LENGTH }
  validates :body, :rationale, length: { maximum: BODY_MAX_LENGTH }
  validates :rationale, presence: true, if: -> { source == "ai" }
  validate :geometry_fits_kind
  validate :file_fits
  validate :references_exist
  validate :verification_names_who

  normalizes :title, with: ->(t) { t.to_s.squish }
  before_validation :clean_properties
  after_destroy :forget_references

  scope :drafts, -> { where(status: "draft") }
  scope :kept, -> { where(status: "active") }
  scope :not_rejected, -> { where.not(status: "rejected") }
  scope :of_kind, ->(kind) { where(kind:) }

  def self.clean(kind, raw)
    clean_hash(SCHEMA.fetch(kind, {}), raw)
  end

  def self.clean_hash(schema, raw)
    raw = raw.to_unsafe_h if raw.respond_to?(:to_unsafe_h)
    raw = {} unless raw.is_a?(Hash)
    raw = raw.stringify_keys
    schema.each_with_object({}) do |(key, type), out|
      next unless raw.key?(key)
      value = clean_value(type, raw[key])
      out[key] = value unless value.nil? || value == "" || value == {} || value == []
    end
  end

  def self.clean_value(type, value)
    case type
    when Hash then clean_hash(type, value)
    when Array then value.to_s.presence_in(type)
    when :string then value.to_s.squish.first(STRING_MAX).presence
    when :text then value.to_s.strip.first(BODY_MAX_LENGTH).presence
    when :texts then texts(value)
    when :url then (url = value.to_s.strip).match?(%r{\Ahttps?://\S+\z}i) ? url.first(2000) : nil
    when :date then (Date.iso8601(value.to_s).iso8601 rescue nil)
    when :integer then (Integer(value.to_s, 10) rescue nil)
    when :boolean then value.nil? || value == "" ? nil : ActiveModel::Type::Boolean.new.cast(value)
    when :ids then Array(value).filter_map { |v| Integer(v.to_s, 10) rescue nil }.uniq.first(50)
    when :codes then Array(value).filter_map { |v| v.to_s.squish.first(40).presence if v.is_a?(String) || v.is_a?(Numeric) }.uniq.first(50)
    when :number then (Float(value.to_s) rescue nil)&.then { |n| n.finite? ? n.round(3) : nil }
    end
  end

  # A list of short texts (the excerpts of a source). A text alone is split
  # on its blank lines; a JSON list sent as text is read as the list.
  def self.texts(value)
    if value.is_a?(String)
      parsed = (JSON.parse(value) rescue nil) if value.strip.start_with?("[")
      value = parsed.is_a?(Array) ? parsed : value.split(/\n\s*\n/)
    end
    Array(value).filter_map { |text| text.to_s.strip.first(EXCERPT_MAX_LENGTH).presence if text.is_a?(String) || text.is_a?(Numeric) }.first(EXCERPTS_MAX)
  end

  def geometry=(value)
    value = self.class.parse_geojson(value) if value.is_a?(Hash) || value.is_a?(String) || value.respond_to?(:to_unsafe_h)
    super(value)
  end

  def draft? = status == "draft"
  def ai? = source == "ai"

  def accept!(user)
    update!(status: "active", decided_by: user, decided_at: Time.current)
  end

  def reject!(user)
    update!(status: "rejected", decided_by: user, decided_at: Time.current)
    forget_references
  end

  def prop(*path) = properties.dig(*path.map(&:to_s))

  def self.season_of(month, day = 1)
    return "winter" if month.zero?

    key = format("%02d-%02d", month, [ day, 1 ].max)
    case key
    when "03-21".."06-20" then "spring"
    when "06-21".."09-20" then "summer"
    when "09-21".."12-20" then "autumn"
    else "winter"
    end
  end

  # « 14 juillet 2021 », « juillet 2021 », « été 2025 », « 2025 ».
  def occurred_label
    iso = prop(:occurred_on)
    return iso unless iso.to_s.match?(/\A\d{4}-\d{2}-\d{2}\z/)

    date = Date.iso8601(iso)
    case prop(:occurred_precision)
    when "year" then date.year.to_s
    when "month" then I18n.l(date, format: "%B %Y")
    when "season" then I18n.t("territories.seasons.#{self.class.season_of(date.month, date.day)}", year: date.month == 12 ? "#{date.year}-#{date.year + 1}" : date.year)
    else I18n.l(date, format: :long)
    end
  rescue Date::Error
    iso
  end

  # --- verification ---

  def verifiable? = VERIFIABLE_KINDS.include?(kind)

  # How far the entry was checked: desk, actor or site. An entry written
  # before the levels existed reads its marker's proof or its lead's visit.
  def verification_level
    return nil unless verifiable?
    prop(:verification) || legacy_level || "desk"
  end

  # Confirmed by an actor, or seen on site: what a public notebook may show.
  def confirmed? = %w[actor site].include?(verification_level)

  # Who checked it, as the dossier names them: the actor's entry, or a name.
  def verifier_name(actors = nil)
    id = prop(:verified_by_id)
    actor = id && (actors ? actors[id] : territory.items.find_by(id:, kind: "actor"))
    actor&.title || prop(:verified_by)
  end

  # --- leads ---

  # No keeper, no lead: who maintains it in year 8 is where projects die.
  def orphan? = kind == "lead" && prop(:keeper, :role).blank?
  def seen_on_site? = prop(:seen_on_site) == true
  def farmer_answer = prop(:farmer, :answer)
  def farmer_contacted? = prop(:farmer, :contacted_on).present? && farmer_answer.present?

  # Drawn as a sharp outline on public land, or once the farmer (or owner)
  # said yes; a fuzzy zone otherwise.
  def sharp? = prop(:land) == "public" || farmer_answer == "yes"

  # Farmland, or land nobody has named yet (leaving the default never slips
  # a lead past the farmer rule).
  def on_farmland? = %w[agricultural unknown].include?(prop(:land) || "unknown")

  # A soil practice (winter cover, rotation, working across the slope) on
  # farmland: it comes first and names no one, so it reaches the working
  # notebook before the farmer answers, without outline; the public version
  # still waits for their yes.
  def soil_practice? = kind == "lead" && prop(:rank) == "soil" && on_farmland?

  def work_family = WORK_FAMILIES.find { |_, kinds| kinds.include?(prop(:work_kind)) }&.first

  # Any other lead on farmland reaches the collège only once the farmer was
  # met and answered: learning about it from the council sets the fire.
  def waiting_for_farmer? = kind == "lead" && on_farmland? && !soil_practice? && !farmer_contacted?

  def as_inertia
    {
      id:, kind:, status:, source:, title:, body:, rationale:,
      geometry: geometry_geojson,
      properties:, occurredLabel: (occurred_label if kind == "marker"),
      file: file.attached? ? { name: file.filename.to_s, byteSize: file.byte_size } : nil,
      verification: verification_level,
      orphan: orphan?, sharp: kind == "lead" ? sharp? : nil, waitingForFarmer: waiting_for_farmer?,
      pendingUpdate: pending_update&.as_review_json(self),
      createdAt: created_at.iso8601, updatedAt: updated_at.iso8601, lockVersion: lock_version
    }
  end

  private
    def clean_properties
      self.properties = self.class.clean(kind, properties)
      normalize_occurrence if kind == "marker"
      sync_verification if verifiable?
    end

    def legacy_level
      case kind
      when "lead" then "site" if prop(:seen_on_site) == true
      when "marker" then PROOF_OF_LEVEL.key(prop(:proof)).then { |level| level == "desk" ? nil : level }
      end
    end

    # The level and the older words for it (a marker's proof, a lead's visit)
    # follow each other: the one that changed wins. A level without a date
    # takes today's; back at the desk, who and when are dropped; confirmed
    # by the very actor it waited for, it leaves that actor's list.
    def sync_verification
      before = properties_was.is_a?(Hash) ? properties_was : {}
      level = properties["verification"]
      legacy_changed =
        case kind
        when "lead" then properties["seen_on_site"] != before["seen_on_site"] || properties["seen_on"] != before["seen_on"]
        when "marker" then properties["proof"] != before["proof"]
        end
      if level.nil? || (legacy_changed && level == before["verification"])
        level = legacy_level || "desk"
        properties["verified_on"] = properties["seen_on"] if level == "site" && kind == "lead" && properties["seen_on"]
      end
      properties["verification"] = level
      if level == "desk"
        properties.except!("verified_by_id", "verified_by", "verified_on")
      else
        properties["verified_on"] ||= Date.current.iso8601
        properties.delete("verified_by_id") if level == "site"
        properties.except!("confirm_with_id", "confirm_question") if level == "actor" && properties["verified_by_id"].present? && properties["verified_by_id"] == properties["confirm_with_id"]
      end
      case kind
      when "lead"
        if level == "site"
          properties["seen_on_site"] = true
          properties["seen_on"] = properties["verified_on"]
        else
          properties.except!("seen_on_site", "seen_on")
        end
      when "marker"
        properties["proof"] = PROOF_OF_LEVEL.fetch(level)
      end
    end

    # « Confirmé par un acteur » says by whom: an actor of the dossier or a name.
    def verification_names_who
      return unless verifiable? && properties["verification"] == "actor"
      errors.add(:properties, :verifier_missing) if properties["verified_by_id"].blank? && properties["verified_by"].blank?
    end

    # occurred_on « 2025 », « 2025-07 » or a day, with its precision
    # (guessed from the shape when none is given): stored as the first day
    # of the period, ISO, so dates sort; a season starts on its solstice
    # or equinox.
    def normalize_occurrence
      raw = properties["occurred_on"].to_s.strip
      return if raw.empty?

      precision = properties["occurred_precision"]
      year, month, day = raw.match(/\A(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?\z/)&.captures
      return unless year

      precision ||= day ? "day" : (month ? "month" : "year")
      value =
        case precision
        when "year" then "#{year}-01-01"
        when "month" then "#{year}-#{month || '01'}-01"
        when "season" then "#{year}-#{SEASON_STARTS.fetch(self.class.season_of(month.to_i, day.to_i))}"
        else day ? raw : "#{year}-#{month || '01'}-01"
        end
      properties["occurred_on"] = value
      properties["occurred_precision"] = precision
    end

    def geometry_fits_kind
      return if geometry.nil?
      type = geometry.geometry_type
      case kind
      when "marker"
        errors.add(:geometry, :invalid) unless type == RGeo::Feature::Point
      when "lead"
        allowed = [ RGeo::Feature::Point, RGeo::Feature::LineString, RGeo::Feature::Polygon, RGeo::Feature::MultiPolygon, RGeo::Feature::MultiLineString ]
        errors.add(:geometry, :invalid) unless allowed.include?(type)
      when "basin"
        errors.add(:geometry, :invalid) unless [ RGeo::Feature::Polygon, RGeo::Feature::MultiPolygon ].include?(type)
      else
        errors.add(:geometry, :invalid)
      end
      return if errors.include?(:geometry) || territory.nil?
      near = self.class.connection.select_value(self.class.sanitize_sql_array([
        "SELECT ST_DWithin(ST_GeomFromEWKT(?)::geography, ST_GeomFromEWKT(?)::geography, 5000)",
        "SRID=4326;#{geometry.as_text}", "SRID=4326;#{territory.boundary.as_text}"
      ]))
      errors.add(:geometry, :outside) unless near
    end

    # A marker or a lead points to a sub-basin of the same territory, a
    # request to an actor and to the source it became. Checked when the
    # pointer changes only, so an entry removed later never blocks the
    # others (forget_references clears it anyway).
    def references_exist
      return if territory.nil?
      before = properties_was.is_a?(Hash) ? properties_was : {}
      REFERENCES.each do |key, kind|
        id = properties[key]
        next if id.nil? || (persisted? && before[key] == id)
        errors.add(:properties, :"#{key.delete_suffix('_id')}") unless territory.items.where(kind:).where.not(status: "rejected").where.not(id: self.id).exists?(id)
      end
    end

    # Once an entry leaves the dossier, nothing points to it any more.
    def forget_references
      return if territory_id.nil?
      keys = (REFERENCES.select { |_, kind| kind == self.kind }.keys + REFERENCE_LISTS.select { |_, kind| kind == self.kind }.keys)
      return if keys.empty?
      TerritoryItem.where(territory_id:).where.not(id:).where("properties ?| array[:keys]", keys:).find_each do |other|
        cleaned = other.properties.dup
        keys.each do |key|
          next unless cleaned.key?(key)
          if cleaned[key].is_a?(Array)
            cleaned[key] = cleaned[key] - [ id ]
            cleaned.delete(key) if cleaned[key].empty?
          elsif cleaned[key] == id
            cleaned.delete(key)
          end
        end
        other.update_columns(properties: cleaned) if cleaned != other.properties
      end
    end

    def file_fits
      return unless file.attached?
      errors.add(:file, :invalid) unless kind == "source"
      errors.add(:file, :too_large) if file.byte_size > MAX_FILE_BYTES
    end
end

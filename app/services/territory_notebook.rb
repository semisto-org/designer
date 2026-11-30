# The « carnet du territoire », read from a territory's dossier, in five
# parts: what the territory says, what the map shows, what was seen on site,
# the layout leads, where to start; it ends with a decision in principle
# (each lead retained, postponed or dismissed, with its reason and date)
# and the next step's budget.
#
# Two versions:
# - working (« carnet de travail »), for the collège communal: every kept
#   lead, those still only seen at the desk listed apart as hypotheses,
#   never on the map; a lead on farmland is left out until the farmer was
#   met and answered (only their number shows).
# - public: leads confirmed by an actor or seen on site only (Michael,
#   2026-11-16: a desk reading of a commune the team does not know is not
#   enough), no outline on private or agricultural land, and only the
#   markers confirmed or seen on site. An actor who confirmed is named by
#   their organisation there, never by their name.
#
# It opens on a summary (#summary, Michael 2026-11-30: the answer in ten
# seconds, « where to act, what, how much »), read from the dossier only:
# nothing is estimated that the dossier does not hold.
#
# Leads come soil practices first, then slowing water upstream, then
# structures: the parcel is the first retention work.
class TerritoryNotebook
  VERSIONS = %w[working public].freeze

  def initialize(territory, version: "working")
    @territory = territory
    @version = VERSIONS.include?(version) ? version : "working"
    @items = territory.items.kept.with_attached_file.order(:created_at).to_a
  end

  def public? = @version == "public"

  def as_inertia
    {
      version: @version,
      territory: @territory.as_inertia.slice(:id, :name, :areaM2, :bbox, :boundary, :teamName, :region, :boundarySource),
      intro: @territory.notebook_text(:intro),
      summary:,
      generatedOn: Date.current.iso8601,
      says: { actors: of(:actor).map { |item| actor(item) }, expectations: of(:expectation).map { |item| expectation(item) } },
      basins: basins.map { |item| basin(item) },
      shows: { markers: markers.map { |item| marker(item) } },
      seen: { markers: markers.select(&:confirmed?).map { |item| marker(item) },
              leads: leads.select { |item| item.verification_level == "site" }.map { |item| { id: item.id, title: item.title, seenOn: item.prop(:verified_on) } } },
      leads: leads.select(&:confirmed?).map { |item| lead(item) },
      hypotheses: public? ? [] : leads.reject(&:confirmed?).map { |item| lead(item).except(:geometry) },
      toConfirm: public? ? 0 : @items.count { |item| item.verifiable? && item.prop(:confirm_with_id).present? },
      waitingForFarmer: public? ? 0 : of(:lead).count(&:waiting_for_farmer?),
      firstSteps: first_steps.map { |item| { id: item.id, title: item.title, order: item.prop(:first_step), thisWinter: item.prop(:this_winter) == true } },
      decision: { nextStep: @territory.notebook_text(:next_step), budget: @territory.notebook_text(:next_step_budget) },
      sources: of(:source).map { |item| source(item) },
      mapFeatures: map_features
    }
  end

  # The notebook in ten seconds: what the dossier counts (never an
  # estimate it does not hold), the sub-basins where to act first, the
  # first steps and the order of cost of the next one, and how far the
  # desk reading was checked (working version only).
  def summary
    damage = markers.select { |item| TerritoryItem::DAMAGE_KINDS.include?(item.prop(:marker_kind)) }
    years = damage.filter_map { |item| item.prop(:occurred_on).to_s[0, 4].presence&.to_i }
    {
      areaKm2: (@territory.area_m2.to_f / 1_000_000).round(1),
      basins: basins.size,
      damage: { count: damage.size, since: years.min, basins: damage.filter_map { |item| basin_id(item) }.uniq.size },
      expectations: { count: of(:expectation).size, validated: of(:expectation).count { |item| item.prop(:validated) == true } },
      actors: of(:actor).size,
      sources: of(:source).size,
      leads: { count: shown_leads.size, byRank: TerritoryItem::RANKS.index_with { |rank| shown_leads.count { |item| item.prop(:rank) == rank } } },
      priorities: priority_basins.first(3).map { |item| priority_json(item) },
      basinPriorities: basins.to_h { |item| [ item.id, basin_priority(item)[:level] ] },
      firstSteps: first_steps.map { |item| { id: item.id, title: item.title, order: item.prop(:first_step), magnitude: item.prop(:magnitude), thisWinter: item.prop(:this_winter) == true } },
      budget: @territory.notebook_text(:next_step_budget).presence,
      fromAi: public? ? nil : @items.count(&:ai?),
      kept: public? ? nil : @items.size,
      progress: public? ? nil : TerritoryConfirmations.new(@territory).counts
    }
  end

  # How urgent a sub-basin is: the team's word (with its reason) when it
  # gave one, else the dated damage told there (two or more: high, one:
  # medium, none: not set, never « low » for lack of knowledge).
  def basin_priority(item)
    count = damage_in(item).size
    set = item.prop(:priority)
    level = set || (count >= 2 ? "high" : (count == 1 ? "medium" : nil))
    { level:, set: set.present?, damage: count }
  end

  private
    def of(kind) = @items.select { |item| item.kind == kind.to_s }

    # The public version leaves out a lead its farmer or owner refused or is
    # still weighing, and a soil practice on farmland until the farmer said
    # yes: publishing it would answer for them.
    def leads
      @leads ||= of(:lead).reject { |item| item.waiting_for_farmer? || (public? && held_from_public?(item)) }
                          .sort_by { |item| [ TerritoryItem::RANKS.index(item.prop(:rank)) || TerritoryItem::RANKS.size, item.created_at ] }
    end

    # Upstream first, as the person numbered them; unnumbered ones last.
    def basins
      @basins ||= of(:basin).sort_by { |item| [ item.prop(:order) || Float::INFINITY, item.title ] }
    end

    def basin(item)
      inside = ->(list) { list.count { |x| x.prop(:basin_id) == item.id } }
      {
        id: item.id, title: item.title, body: item.body, order: item.prop(:order), outlet: item.prop(:outlet),
        areaKm2: item.geometry && area_km2(item),
        seenMarkers: inside.(markers.select(&:confirmed?)),
        priority: basin_priority(item)[:level],
        leads: inside.(public? ? leads.select(&:confirmed?) : leads)
      }
    end

    def area_km2(item)
      m2 = TerritoryItem.connection.select_value(TerritoryItem.sanitize_sql_array([ "SELECT ST_Area(ST_GeomFromEWKT(?)::geography)", "SRID=4326;#{item.geometry.as_text}" ]))
      (m2.to_f / 1_000_000).round(1)
    end

    def basin_id(item)
      id = item.prop(:basin_id)
      id if id && basins.any? { |basin| basin.id == id }
    end

    def markers
      @markers ||= of(:marker).select { |item| !public? || item.confirmed? }
    end

    def sources_by_id = @sources_by_id ||= of(:source).index_by(&:id)

    def source_refs(ids)
      Array(ids).filter_map { |id| sources_by_id[id] }.map { |item| { id: item.id, title: item.title, url: item.prop(:url), author: item.prop(:author), publishedOn: item.prop(:published_on) } }
    end

    # The public version prints an actor by their title, organisation and
    # function only: a description often names the person met, who did not
    # agree to be printed (Michael, 2026-11-30).
    def actor(item)
      { id: item.id, title: item.title, body: (item.body unless public?), organization: item.prop(:organization), function: item.prop(:function), metOn: item.prop(:met_on) }
    end

    def expectation(item)
      { id: item.id, title: item.title, body: item.body, year: item.prop(:year), validated: item.prop(:validated) == true, sources: source_refs(item.prop(:source_ids)) }
    end

    def marker(item)
      { id: item.id, title: item.title, body: item.body, basinId: basin_id(item), occurredOn: item.occurred_label, proof: item.prop(:proof) || "computed",
        markerKind: item.prop(:marker_kind), sources: source_refs(item.prop(:source_ids)), verification: verification(item) }
    end

    def source(item)
      { id: item.id, title: item.title, url: item.prop(:url), author: item.prop(:author), publishedOn: item.prop(:published_on),
        sourceKind: item.prop(:source_kind), rights: item.prop(:rights) || "unknown" }
    end

    def lead(item)
      expectations = of(:expectation).index_by(&:id)
      {
        id: item.id, title: item.title, body: item.body, basinId: basin_id(item),
        rank: item.prop(:rank), theme: item.prop(:theme), land: item.prop(:land) || "unknown", magnitude: item.prop(:magnitude),
        answers: Array(item.prop(:expectation_ids)).filter_map { |id| expectations[id]&.title },
        seenOnSite: item.seen_on_site?, seenOn: item.prop(:seen_on), verification: verification(item),
        farmer: public? ? nil : item.prop(:farmer),
        keeper: item.prop(:keeper), orphan: item.orphan?,
        decision: item.prop(:decision),
        sharp: item.sharp?,
        geometry: drawable?(item) ? item.geometry_geojson : nil
      }
    end

    def actors_by_id = @actors_by_id ||= of(:actor).index_by(&:id)

    # How far the entry was checked, by whom and when. The public version
    # names an actor by their organisation or function, and a free name not
    # at all: the people met did not agree to be printed.
    def verification(item)
      level = item.verification_level
      by =
        if level == "desk" then nil
        elsif public?
          actor = actors_by_id[item.prop(:verified_by_id)]
          actor && (actor.prop(:organization).presence || actor.prop(:function).presence)
        else
          item.verifier_name(actors_by_id)
        end
      { level:, by:, on: (item.prop(:verified_on) unless level == "desk") }
    end

    def damage_in(basin)
      markers.select { |item| item.prop(:basin_id) == basin.id && TerritoryItem::DAMAGE_KINDS.include?(item.prop(:marker_kind)) }
    end

    # Highest priority first, then the most damage, then upstream first.
    def priority_basins
      basins.filter_map do |item|
        priority = basin_priority(item)
        next if priority[:level].nil? || priority[:level] == "low"
        [ item, priority ]
      end.sort_by { |item, priority| [ TerritoryItem::PRIORITIES.index(priority[:level]), -priority[:damage], item.prop(:order) || Float::INFINITY ] }.map(&:first)
    end

    def priority_json(item)
      priority = basin_priority(item)
      events = damage_in(item).sort_by { |marker| marker.prop(:occurred_on).to_s }
      {
        id: item.id, title: item.title, order: item.prop(:order), level: priority[:level], set: priority[:set],
        reason: item.prop(:priority_reason), damage: priority[:damage],
        events: events.map { |marker| { title: marker.title, occurredOn: marker.occurred_label, markerKind: marker.prop(:marker_kind) } },
        leads: shown_leads.count { |lead| lead.prop(:basin_id) == item.id }
      }
    end

    def shown_leads = public? ? leads.select(&:confirmed?) : leads

    def first_steps
      leads.select { |item| (!public? || item.confirmed?) && item.prop(:first_step).to_i.between?(1, 3) }.sort_by { |item| item.prop(:first_step).to_i }
    end

    def held_from_public?(item)
      %w[no thinking].include?(item.farmer_answer) || (item.soil_practice? && item.farmer_answer != "yes")
    end

    # The public version draws leads on public land only. A lead whose farmer
    # said no is never drawn on their field, nor a soil practice before yes.
    def drawable?(item)
      item.geometry && item.confirmed? && item.farmer_answer != "no" &&
        !(item.soil_practice? && item.farmer_answer != "yes") && (!public? || item.prop(:land) == "public")
    end

    def map_features
      outlines = basins.select(&:geometry).map do |item|
        { type: "Feature", geometry: item.geometry_geojson, properties: { kind: "basin", id: item.id, title: item.title, order: item.prop(:order), priority: basin_priority(item)[:level] } }
      end
      features = outlines + markers.select(&:geometry).map do |item|
        { type: "Feature", geometry: item.geometry_geojson, properties: { kind: "marker", id: item.id, title: item.title, proof: item.prop(:proof) || "computed" } }
      end
      features + leads.select { |item| drawable?(item) }.map do |item|
        { type: "Feature", geometry: item.geometry_geojson, properties: { kind: "lead", id: item.id, title: item.title, sharp: item.sharp?, rank: item.prop(:rank) } }
      end
    end
end

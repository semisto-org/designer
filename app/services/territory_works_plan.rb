# The « plan des ouvrages » of a territory (Michael, 2026-11-30): what a
# collège communal can send to implementation. One A2 plan with every work
# numbered (upstream first), and one A3 sheet per work: where, why here,
# how much (lengths and areas measured on the outline when the dossier does
# not give them), which species, who keeps it, when, and who could fund it.
#
# A work is a kept lead. Nothing is estimated that the dossier does not
# hold, and no work carries an amount (Michael, 2026-11-30: quantities
# only); the plan prices the next step alone, as the notebook does.
#
# Two versions, like the notebook:
# - working: every kept lead. One only read at the desk is drawn dashed and
#   stamped « à vérifier sur place »; one on farmland or private land whose
#   farmer or owner has not said yes is a fuzzy zone, never a line on a
#   parcel, and names no one.
# - public: the leads the public notebook shows (confirmed or seen on site,
#   never against the farmer's answer), drawn on public land only.
class TerritoryWorksPlan
  def initialize(territory, version: "working")
    @territory = territory
    @notebook = TerritoryNotebook.new(territory, version:)
  end

  def public? = @notebook.public?
  def version = public? ? "public" : "working"

  def as_inertia
    {
      version:,
      generatedOn: Date.current.iso8601,
      territory: @territory.as_inertia.slice(:id, :name, :areaM2, :bbox, :boundary, :teamName, :boundarySource),
      base: base_json,
      basins: @notebook.basins.select(&:geometry).map { |item| { id: item.id, title: item.title, order: item.prop(:order), priority: @notebook.basin_priority(item)[:level], geometry: item.geometry_geojson } },
      works: works.map { |work| work_json(work) },
      totals:,
      budget: @territory.notebook_text(:next_step_budget).presence
    }
  end

  # The works in the order of the plan: sub-basin from upstream, then soil
  # first, slowing water, structures; numbered from 1.
  def works
    @works ||= begin
      order = @notebook.basins.each_with_index.to_h { |basin, index| [ basin.id, index ] }
      shown.sort_by do |item|
        [ order.fetch(item.prop(:basin_id), order.size), TerritoryItem::RANKS.index(item.prop(:rank)) || TerritoryItem::RANKS.size, item.created_at ]
      end
    end
  end

  def totals
    jsons = works.map { |work| work_json(work) }
    trees = jsons.select { |work| work[:family] == "tree" }
    {
      count: jsons.size,
      byStatus: %w[verified to_check fuzzy].index_with { |status| jsons.count { |work| work[:status] == status } },
      treeLengthM: trees.sum { |work| work[:quantities][:lengthM].to_f }.round,
      treeAreaM2: trees.sum { |work| work[:quantities][:areaM2].to_f }.round,
      trees: jsons.sum { |work| work[:quantities][:trees].to_i },
      shrubs: jsons.sum { |work| work[:quantities][:shrubs].to_i },
      volumeM3: jsons.sum { |work| work[:quantities][:volumeM3].to_f }.round
    }
  end

  private
    # Working: every kept lead (a lead waiting for its farmer becomes a
    # fuzzy zone). Public: what the public notebook shows, confirmed only.
    def shown
      public? ? @notebook.leads.select(&:confirmed?) : @notebook.of(:lead)
    end

    # verified: confirmed and drawn sharp; to_check: only read at the desk;
    # fuzzy: on land whose farmer or owner has not said yes.
    def status(item)
      return "fuzzy" unless item.sharp?
      item.confirmed? ? "verified" : "to_check"
    end

    def drawn?(item)
      item.geometry && (!public? || item.prop(:land) == "public")
    end

    def work_json(item)
      @work_json ||= {}
      @work_json[item.id] ||= begin
        measure = measures[item.id] || {}
        given = item.prop(:quantities) || {}
        basin = basins_by_id[item.prop(:basin_id)]
        {
          number: works.index(item) + 1, id: item.id, title: item.title, body: item.body,
          workKind: item.prop(:work_kind), family: item.work_family || "other",
          rank: item.prop(:rank), theme: item.prop(:theme), land: item.prop(:land) || "unknown",
          status: status(item), verification: @notebook.verification(item),
          confirmWith: (public? ? nil : actors_by_id[item.prop(:confirm_with_id)]&.then { |actor| actor.prop(:organization).presence || actor.title }),
          basin: basin && { id: basin.id, title: basin.title, order: basin.prop(:order), priority: @notebook.basin_priority(basin)[:level], reason: basin.prop(:priority_reason) },
          damage: basin ? @notebook.damage_in(basin).sort_by { |marker| marker.prop(:occurred_on).to_s }.map { |marker| { title: marker.title, occurredOn: marker.occurred_label, markerKind: marker.prop(:marker_kind) } } : [],
          answers: Array(item.prop(:expectation_ids)).filter_map { |id| expectations_by_id[id] }.map { |exp| { title: exp.title, year: exp.prop(:year) } },
          quantities: {
            lengthM: given["length_m"] || measure[:length_m]&.round, lengthMeasured: given["length_m"].nil? && measure[:length_m].present?,
            areaM2: given["area_m2"] || measure[:area_m2]&.round, areaMeasured: given["area_m2"].nil? && measure[:area_m2].present?,
            trees: given["trees"], shrubs: given["shrubs"], volumeM3: given["volume_m3"]
          },
          species: Array(item.prop(:species)),
          magnitude: item.prop(:magnitude),
          keeper: item.prop(:keeper),
          timing: item.prop(:timing), thisWinter: item.prop(:this_winter) == true, firstStep: item.prop(:first_step),
          funding: item.prop(:funding),
          decision: item.prop(:decision),
          geometry: drawn?(item) ? item.geometry_geojson : nil,
          anchor: drawn?(item) ? measure[:anchor] : nil,
          bbox: drawn?(item) ? measure[:bbox] : nil
        }
      end
    end

    # Length of a line, area of a surface, a point to pin its number on and
    # its extent, measured in PostGIS (metres on the ground).
    def measures
      @measures ||= begin
        ids = works.select(&:geometry).map(&:id)
        if ids.empty?
          {}
        else
          sql = TerritoryItem.sanitize_sql_array([ <<~SQL, ids ])
            SELECT id,
              CASE WHEN ST_Dimension(geometry) = 1 THEN ST_Length(geometry::geography) END AS length_m,
              CASE WHEN ST_Dimension(geometry) = 2 THEN ST_Area(geometry::geography) END AS area_m2,
              ST_X(anchor) AS x, ST_Y(anchor) AS y,
              ST_XMin(geometry) AS w, ST_YMin(geometry) AS s, ST_XMax(geometry) AS e, ST_YMax(geometry) AS n
            FROM (
              SELECT id, geometry,
                CASE WHEN GeometryType(geometry) = 'LINESTRING' THEN ST_LineInterpolatePoint(geometry, 0.5) ELSE ST_PointOnSurface(geometry) END AS anchor
              FROM territory_items WHERE id IN (?)
            ) measured
          SQL
          TerritoryItem.connection.select_all(sql).to_a.to_h do |row|
            [ row["id"], {
              length_m: row["length_m"]&.to_f, area_m2: row["area_m2"]&.to_f,
              anchor: [ row["x"].to_f.round(6), row["y"].to_f.round(6) ],
              bbox: %w[w s e n].map { |key| row[key].to_f.round(6) }
            } ]
          end
        end
      end
    end

    def basins_by_id = @basins_by_id ||= @notebook.basins.index_by(&:id)
    def expectations_by_id = @expectations_by_id ||= @notebook.of(:expectation).index_by(&:id)
    def actors_by_id = @actors_by_id ||= @notebook.of(:actor).index_by(&:id)

    # The region's aerial photo (its default raster base), else any raster
    # base: the plan is read on the photo, like a field visit from above.
    def base_json
      bases = @territory.readable_layers.select { |layer| layer.base? && layer.raster? }
      layer = bases.find(&:default?) || bases.first
      layer && { key: layer.key, name: layer.name, tileUrl: layer.tile_url, tileSize: layer.tile_size, minZoom: layer.min_zoom, maxZoom: layer.max_zoom,
                 attribution: ActionController::Base.helpers.strip_tags(layer.attribution.to_s).squish.presence }
    end
end

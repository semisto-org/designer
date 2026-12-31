# A line that carries water (pipe, ditch, swale, irrigation line: the kinds
# marked `links: true` in config/map_elements.yml) knows the elements it
# leaves and reaches: `properties.from_id` at its first point, `to_id` at its
# last one. The person draws as usual: an end drawn within SNAP_M of a tank,
# a pond, a roof, a paddock… snaps to it, and the inspector lets them change
# it. A swale or a ditch takes water anywhere along it (`receives: true` in
# the library): a pipe can end on it, or a ditch start from it, but a tank or
# a pond drawn as close wins the snap. Reshaping the line reads its ends again,
# unless the same save names them; an end that did not move keeps its element,
# and so does a whole line carried along with it (`keep_links`, Arrangement).
# A line never leaves and reaches the same element: a gutter drawn from a roof
# to the tank against its wall ends at the tank, or at nothing yet, not at the
# roof it came from. A blank value says « connected to nothing ».
#
# A spillway is a point: it leaves the pond whose edge it is set on, and that
# pond is its `from_id`. Set on a pond still to dig, it is still to dig too,
# unless the save says otherwise.
#
# WaterLinks::Report turns a link into the drop between its ends (a tank's
# height above ground plus the slope), hence the pressure at the outlet.
module MapFeature::WaterLinks
  extend ActiveSupport::Concern

  SNAP_M = 2.0
  ENDS = { "from_id" => :start_point, "to_id" => :end_point }.freeze
  # Where storage and distribution elements live (a roof, a tank, a pond, a
  # raised bed, a paddock, a tap). Plants and annotations are not endpoints.
  # A terrace, a yard, a path or a drawn zone collects rain for a tank (WaterLinks::Collection).
  ENDPOINT_LAYERS = %w[existing water access structures animals networks drawings].freeze
  ENDPOINT_GEOMETRIES = %w[ST_Point ST_Polygon ST_MultiPolygon].freeze
  LINE_GEOMETRIES = %w[ST_LineString ST_MultiLineString].freeze

  included do
    # Not stored: the save says itself what the ends are tied to.
    attribute :keep_links, :boolean, default: false

    before_validation :snap_water_link_ends
    before_validation :tie_spillway, if: -> { kind == "spillway" }
    validate :water_link_ends_on_map
  end

  class_methods do
    # Elements of the map a link can start from or end at, nearest first to
    # a point (lng, lat) when given.
    def water_link_endpoints(map, near: nil, within: nil, except: nil)
      areas = map.features.where.not(kind: MapElements.link_kinds)
        .where("ST_GeometryType(map_features.geometry) IN (?)", ENDPOINT_GEOMETRIES)
      lines = map.features.where(kind: MapElements.receiving_line_kinds + MapElements.collecting_line_kinds)
        .where("ST_GeometryType(map_features.geometry) IN (?)", LINE_GEOMETRIES)
      scope = map.features.where.not(status: "rejected").where(layer: ENDPOINT_LAYERS).merge(areas.or(lines))
      scope = scope.where.not(id: except) if except
      return scope unless near

      point = sanitize_sql_array([ "ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography", *near.map(&:to_f) ])
      scope = scope.where("ST_DWithin(map_features.geometry::geography, #{point}, ?)", within) if within
      # A tank or a pond before the swale or path that runs past it; a point
      # (a downspout on its roof, a tank by its pond) before the area around
      # it; then the nearest.
      line_last = sanitize_sql_array([ "ST_GeometryType(map_features.geometry) IN (?)", LINE_GEOMETRIES ])
      point_first = "ST_GeometryType(map_features.geometry) = 'ST_Point'"
      scope.order(Arel.sql("(#{line_last}) ASC, (#{point_first}) DESC, ST_Distance(map_features.geometry::geography, #{point})"))
    end
  end

  def water_link? = MapElements.link_kinds.include?(kind)

  # Ids of the elements at each end (nil: none).
  def water_link_from_id = water_link_end("from_id")
  def water_link_to_id = water_link_end("to_id")

  # [lng, lat] of the line's first or last point.
  def water_link_point(key)
    return nil unless geometry.respond_to?(:start_point)
    point = geometry.public_send(ENDS.fetch(key))
    [ point.x, point.y ]
  end

  private
    def water_link_end(key)
      value = properties.to_h[key]
      Integer(value.to_s, exception: false) if value.present?
    end

    def snap_water_link_ends
      return unless map && geometry && water_link?

      before = new_record? ? {} : (attribute_in_database(:properties) || {})
      reshaped = new_record? || will_save_change_to_geometry?
      self.properties = (properties || {}).to_h.deep_stringify_keys
      ENDS.each_key do |key|
        named = new_record? ? properties.key?(key) : before[key] != properties[key]
        if named
          properties.delete(key) if properties[key].blank?
        elsif reshaped && !keep_links && !(properties[key].present? && end_unmoved?(key))
          found = self.class.water_link_endpoints(map, near: water_link_point(key), within: SNAP_M, except: [ id, other_end_id(key) ].compact).pick(:id)
          found ? properties[key] = found : properties.delete(key)
        end
      end
    end

    def tie_spillway
      return unless map && geometry.respond_to?(:x) && (new_record? || will_save_change_to_geometry?) && !keep_links
      self.properties = (properties || {}).to_h.deep_stringify_keys
      before = new_record? ? {} : (attribute_in_database(:properties) || {})
      return if properties["from_id"].present? && before["from_id"] != properties["from_id"]

      pond = pond_at(geometry)
      pond ? properties["from_id"] = pond.id : properties.delete("from_id")
      properties["planned"] = true if new_record? && !properties.key?("planned") && !properties.key?("built_on") && pond&.planned?
    end

    # The pond whose edge is nearest a point, within a spillway's reach.
    def pond_at(point)
      here = self.class.sanitize_sql_array([ "ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography", point.x, point.y ])
      map.features.where(kind: Relief::OverflowPoint::KINDS).where.not(status: "rejected")
        .where("ST_GeometryType(map_features.geometry) = 'ST_Polygon' AND ST_DWithin(ST_Boundary(map_features.geometry)::geography, #{here}, ?)", Relief::OverflowPoint::SNAP_M)
        .order(Arel.sql("ST_Distance(ST_Boundary(map_features.geometry)::geography, #{here})")).first
    end

    # What the line leaves, for where it goes; for where it leaves, what it was said to reach.
    def other_end_id(key) = water_link_end((ENDS.keys - [ key ]).first)

    def end_unmoved?(key)
      was = geometry_in_database
      return false unless was.respond_to?(:start_point)
      was = was.public_send(ENDS.fetch(key))
      [ was.x, was.y ] == water_link_point(key)
    end

    # Only an end named or changed by this save is checked: one whose
    # element was deleted since stays as it was (« Annuler » may bring the
    # element back) and never blocks renaming or deleting the line.
    def water_link_ends_on_map
      return unless water_link?

      before = new_record? ? {} : (attribute_in_database(:properties) || {}).to_h
      ENDS.each_key do |key|
        next if properties.to_h[key].blank?
        next if before[key].to_s == properties.to_h[key].to_s
        id = water_link_end(key)
        next if id && id != self.id && map && self.class.water_link_endpoints(map).exists?(id:)
        errors.add(:base, :water_link, message: I18n.t("water_links.errors.unknown_end"))
      end
    end
end

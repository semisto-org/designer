require "test_helpers/synthetic_terrain_helper"

# A slope that falls 10 cm per metre to the south, with a house and an old
# walnut that stand on it, and a swale to dig across it: 40 m of it, between
# the two.
module FieldDayHelper
  include SyntheticTerrainHelper

  ORIGIN = [ 4.9005, 50.3405 ].freeze

  def field_map(owner: users(:michael), relief: true)
    map = Map.create!(name: "Coteau", owner:, region: regions(:wallonia))
    map.update!(boundary: square(lng: 4.9, lat: 50.34, size: 0.001))
    synthetic_terrain(map, margin_m: 20) { |_dx, dy| 200 + dy * 0.1 } if relief
    map
  end

  # The position so many metres east and north of the middle of the land.
  def spot(x, y) = FieldDay::Geodesy.travel(ORIGIN, x, y).map { _1.round(9) }

  def line_of(*spots) = { type: "LineString", coordinates: spots.map { spot(*_1) } }
  def outline_of(*spots) = { type: "Polygon", coordinates: [ [ *spots, spots.first ].map { spot(*_1) } ] }
  def dot(x, y) = { type: "Point", coordinates: spot(x, y) }

  def house(map) = map.features.create!(layer: "existing", kind: "building", name: "La maison", geometry: outline_of([ -20, 14 ], [ -10, 14 ], [ -10, 22 ], [ -20, 22 ]))
  def walnut(map) = map.features.create!(layer: "existing", kind: "existing_tree", name: "Le grand noyer", geometry: dot(16, 18), properties: { "crown_diameter_m" => 9 })

  def swale(map, **properties)
    map.features.create!(layer: "water", kind: "swale", name: "La baissière", geometry: line_of([ -20, 0 ], [ 20, 0 ]), properties: { "planned" => true }.merge(properties.stringify_keys))
  end

  # What PostGIS measures between two positions (m).
  def postgis(a, b)
    ActiveRecord::Base.connection.select_value(ActiveRecord::Base.sanitize_sql([
      "SELECT ST_Distance(ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography, ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography)", *a, *b
    ])).to_f
  end
end

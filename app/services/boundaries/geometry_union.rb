# Unions GeoJSON polygons into one clean MultiPolygon in SRID 4326, with
# PostGIS: repair (ST_MakeValid), snap to a ~1 cm grid so shared parcel
# edges merge, close slivers thinner than ~10 cm between neighbours (a
# tiny mitred buffer out and back), keep only the polygonal parts.
module Boundaries
  module GeometryUnion
    class Empty < StandardError; end

    # ~5 cm in degrees at our latitudes: closes cadastral slivers, keeps corners.
    SLIVER = 0.0000007

    module_function

    # geometries: GeoJSON hashes (Polygon / MultiPolygon). srid: of the input.
    def call(geometries, srid: 4326)
      return nil if geometries.empty?
      connection = ActiveRecord::Base.connection
      srid = Integer(srid)
      parts = geometries.map do |geometry|
        "ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(#{connection.quote(geometry.to_json)}), #{srid}), 4326)"
      end
      sql = <<~SQL.squish
        WITH input AS (
          SELECT ST_MakeValid(ST_SnapToGrid(ST_MakeValid(g), 0.0000001)) AS g
          FROM unnest(ARRAY[#{parts.join(", ")}]) AS g
        ), merged AS (
          SELECT ST_CollectionExtract(ST_MakeValid(ST_UnaryUnion(ST_Collect(g))), 3) AS g FROM input
        ), closed AS (
          SELECT ST_CollectionExtract(ST_MakeValid(
            ST_Buffer(ST_Buffer(g, #{SLIVER}, 'join=mitre mitre_limit=5'), -#{SLIVER}, 'join=mitre mitre_limit=5')
          ), 3) AS g FROM merged
        )
        SELECT ST_AsGeoJSON(ST_Multi(CASE WHEN ST_IsEmpty(closed.g) THEN merged.g ELSE closed.g END), 8)
        FROM closed, merged
      SQL
      json = connection.select_value(sql, "Boundaries::GeometryUnion")
      geojson = json && JSON.parse(json)
      raise Empty, "empty union" if geojson.nil? || Array(geojson["coordinates"]).empty?
      geojson
    rescue ActiveRecord::StatementInvalid => error
      raise Empty, error.message
    end

    # `geometry` with `part` taken out of it (both GeoJSON hashes in 4326):
    # a parcel one does not own after all. What is left thinner than ~10 cm
    # along the shared edges goes with it. nil when nothing is left.
    def without(geometry, part)
      sql = <<~SQL.squish
        WITH rest AS (
          SELECT ST_CollectionExtract(ST_MakeValid(ST_Difference(
            ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(:whole), 4326)), ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(:part), 4326))
          )), 3) AS g
        ), clean AS (
          SELECT ST_CollectionExtract(ST_MakeValid(
            ST_Buffer(ST_Buffer(g, -:sliver, 'join=mitre mitre_limit=5'), :sliver, 'join=mitre mitre_limit=5')
          ), 3) AS g FROM rest
        )
        SELECT ST_AsGeoJSON(ST_Multi(g), 8) FROM clean WHERE NOT ST_IsEmpty(g)
      SQL
      json = ActiveRecord::Base.connection.select_value(
        ActiveRecord::Base.sanitize_sql_array([ sql, { whole: geometry.to_json, part: part.to_json, sliver: SLIVER } ]), "Boundaries::GeometryUnion.without"
      )
      json && JSON.parse(json)
    end
  end
end

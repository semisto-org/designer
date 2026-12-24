module Flood
  # Points from one coordinate system to another, many at once.
  module Places
    module_function

    def transform(points, from, to)
      return [] if points.empty?

      sql = ApplicationRecord.sanitize_sql([ <<~SQL.squish, { points: points.map { |x, y| [ x.to_f, y.to_f ] }.to_json, from: from.to_i, to: to.to_i } ])
        SELECT ST_X(p), ST_Y(p) FROM (
          SELECT k, ST_Transform(ST_SetSRID(ST_MakePoint((point ->> 0)::float8, (point ->> 1)::float8), :from), :to) AS p
          FROM jsonb_array_elements(CAST(:points AS jsonb)) WITH ORDINALITY AS given(point, k)
        ) placed ORDER BY k
      SQL
      ApplicationRecord.connection.select_rows(sql).map { |x, y| [ x.to_f, y.to_f ] }
    end
  end
end

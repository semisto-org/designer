module Climate
  # Fruit trees the place's winters are too mild for, or its summers too
  # cool to ripen (K02, Eric, December 2026): each species or variety of
  # the map with a chill requirement (`chill_hours`) or a need of warmth
  # (`growing_degree_days`, base 10 °C) is compared, winter by winter and
  # year by year, with what the place had (ObservedClimate::Chill, ERA5-Land
  # at the map's cell). As soon as a value is known and the latest winters
  # or summers fell short: « à risque depuis N ans ». Empty while the
  # values are not filled in (most of the catalogue for now) or the
  # observed climate is not computed yet.
  #
  #   Climate::ChillRisk.new(map).lines
  #   # => [{ species_id:, variety_id:, name:, feature_ids:, need:, kind: "chill" | "warmth",
  #   #       since_years: 3, short_of_last: 5, of_last: 10, last: { year: "2024", value: 640 } }]
  class ChillRisk
    LAST_YEARS = 10

    def initialize(map, climate: nil)
      @map = map
      @climate = climate
    end

    def lines
      @lines ||= begin
        record = chill_record
        record ? groups.flat_map { |key, plants| lines_for(key, plants, record) } : []
      end
    end

    # The risk items of the « Risques extrêmes » panel, as Risks::Assessment#item arguments.
    def items
      lines.map do |line|
        points = line[:points]
        point = points.empty? ? nil : [ (points.sum(&:first) / points.size).round(7), (points.sum(&:last) / points.size).round(7) ]
        severity = line[:since_years] >= 3 ? "high" : "watch"
        scope = "risks.chill.#{line[:kind]}"
        [ "chill:#{line[:kind]}:#{line[:species_id]}-#{line[:variety_id]}", "chill", severity, line[:feature_ids], point,
          I18n.t("#{scope}.title", name: line[:name], count: line[:since_years]),
          I18n.t("#{scope}.why", need: line[:need], value: line[:last][:value], year: line[:last][:year],
                 short: line[:short_of_last], of: line[:of_last]),
          I18n.t("#{scope}.todo") ]
      end
    end

    private
      def chill_record
        indicators = @climate || ObservedClimate::MapReport.new(@map).record&.indicators
        chill = indicators.is_a?(Hash) ? indicators["chill"] || indicators[:chill] : nil
        chill.is_a?(Hash) ? chill.deep_stringify_keys : nil
      end

      # Plants of the map by [species, variety].
      def groups
        @map.features.active.in_design.where(layer: "plants", kind: MapFeature::PLANT).to_a
            .select(&:plant_species_id).group_by { [ _1.plant_species_id, _1.plant_variety_id ] }
      end

      def lines_for((species_id, variety_id), plants, record)
        species = species_index[species_id] or return []
        variety = variety_id && variety_index[variety_id]
        name = variety ? "#{species.common_name || species.latin_name} « #{variety.name} »" : (species.common_name || species.latin_name)
        needs = {
          "chill" => [ variety&.chill_hours || species.chill_hours, record["winters"] ],
          "warmth" => [ variety&.growing_degree_days || species.growing_degree_days, record["gdd_base10"] ]
        }
        needs.filter_map do |kind, (need, by_year)|
          next unless need.to_i.positive? && by_year.is_a?(Hash) && by_year.any?
          recent = by_year.sort_by { _1.first.to_i }.last(LAST_YEARS)
          since = recent.reverse.take_while { _2.to_i < need }.size
          next if since.zero?
          year, value = recent.last
          { species_id:, variety_id:, name:, kind:, need:, feature_ids: plants.map(&:id), points: plants.filter_map { point(_1) },
            since_years: since, short_of_last: recent.count { _2.to_i < need }, of_last: recent.size, last: { year:, value: value.to_i } }
        end
      end

      def point(feature)
        geometry = feature.geometry
        geometry.respond_to?(:x) ? [ geometry.x, geometry.y ] : nil
      end

      def species_index = @species_index ||= PlantSpecies.where(id: groups.keys.map(&:first).uniq).includes(:common_names).index_by(&:id)

      def variety_index = @variety_index ||= PlantVariety.where(id: groups.keys.map(&:last).compact.uniq).index_by(&:id)
  end
end

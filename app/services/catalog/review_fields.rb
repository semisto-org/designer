module Catalog
  # The fields a reviewer reads on a sheet, in the order they read them, and
  # how each value is written. `min_temperature_c` follows the hardiness zone
  # and the look in 3D is painted elsewhere (record_plant_looks): neither is
  # asked here.
  module ReviewFields
    KINDS = {
      "common_names" => "text", "common_names_nl" => "text",
      "plant_type" => "one", "strata" => "one", "foliage_type" => "one", "life_cycle" => "one", "growth_rate" => "one",
      "height_max_m" => "metres", "spread_max_m" => "metres",
      "exposures" => "many", "soil_moisture" => "many", "soil_richness" => "one",
      "flowering_months" => "months", "harvest_months" => "months",
      "fertility" => "one", "edible_parts" => "many", "eco_services" => "many",
      "hardiness_zone" => "zone", "native_countries" => "countries",
      # Read when the sheet has them, they wait for no answer.
      "height_min_m" => "metres", "spread_min_m" => "metres", "root_system" => "one", "crown_form" => "one",
      "soil_types" => "many", "soil_ph" => "many", "fruiting_months" => "months", "pruning_months" => "months",
      "toxic_for" => "many", "invasive_countries" => "countries",
      "watering_need" => "rating", "edible_rating" => "rating", "medicinal_rating" => "rating",
      "maturity_years" => "years", "production_start_year" => "years",
      "chill_hours" => "count", "growing_degree_days" => "count"
    }.freeze
    # Shown even when they are empty: a page may answer them, or the garden.
    MAIN = KINDS.keys.first(19).freeze
    NAME_LANGUAGES = { "common_names" => "fr", "common_names_nl" => "nl" }.freeze
    LISTS = %w[many months countries].freeze

    module_function

    def names = KINDS.keys
    def kind(field) = KINDS[field.to_s]
    def list?(field) = LISTS.include?(kind(field))

    # The value of the sheet itself: the strata a designer sees may be deduced
    # from the habit, this one is what the catalogue holds.
    def value(species, field)
      if (language = NAME_LANGUAGES[field])
        return species.common_names.detect { _1.language == language }&.name
      end
      value = species.public_send(field)
      value.is_a?(BigDecimal) ? value.to_f : value
    end

    def options(field)
      return unless %w[one many].include?(kind(field))
      field == "strata" ? PlantVocabulary::STRATA : PlantVocabulary.keys(field.to_sym)
    end

    # What the interface needs to draw and edit each field.
    def as_json = names.index_with { |field| { kind: kind(field), main: MAIN.include?(field), options: options(field) }.compact }

    # A value as a person or a page gives it, read for this field: [ok, value].
    # An empty value is an answer too (« la fiche ne dit rien »).
    def cast(field, raw)
      blank = raw.nil? || raw == "" || raw == []
      return [ true, list?(field) ? [] : nil ] if blank

      value = case kind(field)
      when "text" then raw.to_s.squish.then { |text| text if text.length.between?(1, 120) }
      when "one" then raw.to_s.presence_in(options(field))
      when "many" then Array(raw).map(&:to_s).uniq.then { |keys| keys if (keys - options(field)).empty? }
      when "countries" then Array(raw).map { _1.to_s.upcase }.uniq.sort.then { |codes| codes if codes.all?(/\A[A-Z]{2}\z/) }
      when "months" then Array(raw).map(&:to_i).uniq.sort.then { |months| months if months.all? { _1.between?(1, 12) } }
      when "metres" then number(raw)&.then { |n| n.round(2) if n.positive? && n < 200 }
      when "zone" then whole(raw, 1..13)
      when "rating" then whole(raw, 1..5)
      when "years" then whole(raw, 1..199)
      when "count" then whole(raw, field == "chill_hours" ? PlantSpecies::CHILL_HOURS : PlantSpecies::DEGREE_DAYS)
      end
      [ !value.nil?, value ]
    end

    def number(raw) = Float(raw.to_s.tr(",", "."), exception: false)
    def whole(raw, range) = number(raw)&.then { |n| n.to_i if n == n.to_i && range.cover?(n) }
  end
end

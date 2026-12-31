module Ideas
  # « Une autre idée »: a tracing sheet laid over the plan as it stands. The
  # idea looked at keeps everything; the new one starts as an exact copy of
  # it, to change at will. What is common to every idea is not copied: it
  # parts by itself the day one idea changes it (relief/ideas/apart.ts).
  #
  #   Ideas::Start.new(map:, by:).call(from: 45) # => the new MapVariant
  class Start
    # The idea made to hold the plan as it stood, when there was none yet.
    attr_reader :plan

    def initialize(map:, by:)
      @map = map
      @by = by
    end

    # `from`: the idea copied (none on a map that has only its plan).
    # Raises ActiveRecord::RecordInvalid past MapVariant::MAX_PER_MAP.
    def call(from: nil)
      map.with_lock do
        # The plan as it stands becomes an idea of its own, and stays the retained one.
        first = map.variants.first || (@plan = map.variants.create!(name: I18n.t("relief_ideas.plan_name"), created_by: by))
        source = map.variants.find_by(id: from) || first
        idea = map.variants.create!(name: next_name, created_by: by)
        copy(source, idea)
        idea
      end
    end

    private
      attr_reader :map, :by

      # « Une autre idée », then « Une autre idée 2 ».
      def next_name
        taken = map.variants.pluck(:name).map { MapVariant.name_key(_1) }
        base = I18n.t("relief_ideas.new_name")
        (1..).lazy.map { |n| n == 1 ? base : "#{base} #{n}" }.find { taken.exclude?(MapVariant.name_key(_1)) }
      end

      def copy(source, idea)
        # In the order they were drawn: what names another (a ditch, its pond) comes after it.
        twins = source.features.where(status: "active").includes(:patch_items).order(:id).to_h do |feature|
          twin = MapVariant.copy_feature!(feature, into: idea, by:)
          feature.patch_items.each { |item| twin.patch_items.create!(item.slice(:species_id, :variety_id, :strata, :density, :count, :position)) }
          [ feature.id, twin ]
        end
        twins.each_value { |twin| name_twins!(twin, twins) }
      end

      # The copy of a ditch leaves the copy of its pond.
      def name_twins!(twin, twins)
        named = twin.properties.slice(*Arrangement::NAMING).to_h { |key, value| [ key, twin_of(value, twins) ] }
        twin.update!(properties: twin.properties.merge(named)) unless named == twin.properties.slice(*named.keys)
      end

      # A pond's soil may go to several places: [{ "to" => 12 }, { "to" => 14, "m3" => 5 }].
      def twin_of(value, twins)
        case value
        when Array then value.map { |one| one.is_a?(Hash) && one["to"] ? one.merge("to" => twin_of(one["to"], twins)) : one }
        when Integer, /\A\d+\z/ then twins[value.to_i]&.id || value
        else value
        end
      end
  end
end

class GardenDiagnosis
  # What the painted plan of the diagnosis draws, in [lng, lat]: the outline,
  # the big shapes (buildings, water, beds, woods, hedges, paths, overhead
  # lines for those who may see networks) and every plant with its size at
  # each moment (today, years 5, 15 and 30). `beds` are the kitchen garden
  # beds with the sun they get at each of those moments.
  class Plan
    BUILDINGS = Risks::Assessment::BUILDING_KINDS
    WATER = %w[pond basin wetland dry_pond swale ditch river].freeze
    HEDGES = HedgeGrowth::KINDS
    PATHS = %w[path path_existing track].freeze
    WALLS = %w[wall fence].freeze
    BED = "raised_bed".freeze
    MAX_SHAPES = 400
    MAX_PLANTS = 1500

    Bed = Data.define(:id, :name, :point, :hours, :main_shade)

    def initialize(map, sun:, include_networks: false)
      @map = map
      @sun = sun
      @include_networks = include_networks
    end

    def as_json(*)
      {
        boundary: @map.geometry_geojson(:boundary),
        moments: @sun.moments.map(&:first),
        shapes: shapes.first(MAX_SHAPES),
        plants: plants.first(MAX_PLANTS),
        beds: beds.map { { id: _1.id, name: _1.name, hours: _1.hours } }
      }
    end

    # The beds of the kitchen garden: raised beds, and the ground marked as
    # « Potager ».
    def beds
      @beds ||= begin
        list = features.select { bed?(_1) }.first(12)
        labels = MapFeature.labels_for(list)
        points = MapFeature.where(id: list.map(&:id)).pluck(:id, Arel.sql("ST_AsGeoJSON(ST_PointOnSurface(geometry))")).to_h
        list.map do |bed|
          point = JSON.parse(points[bed.id])["coordinates"].map { _1.round(7) }
          Bed.new(id: bed.id, name: bed.name.presence || bed_name(bed, labels), point:, **@sun.spot(*point))
        end
      end
    end

    def features = @features ||= @map.features.active.in_design.order(:id).to_a.reject(&:removed?)

    private
      def bed?(feature) = feature.kind == BED || (feature.kind == "land_cover" && feature.properties.to_h["cover"] == "vegetable_garden")

      def bed_name(bed, labels) = bed.kind == BED ? labels[bed.id] : I18n.t("diagnosis.kitchen_garden")

      def shapes
        features.filter_map do |feature|
          group = group_of(feature) or next
          { id: feature.id, group:, geometry: feature.geometry_geojson }
        end
      end

      def group_of(feature)
        kind, cover = feature.kind, feature.properties.to_h["cover"]
        if BUILDINGS.include?(kind) then "building"
        elsif WATER.include?(kind) then "water"
        elsif bed?(feature) then "bed"
        elsif kind == "land_cover" && cover == "woodland" then "wood"
        elsif HEDGES.include?(kind) then "hedge"
        elsif PATHS.include?(kind) then "path"
        elsif WALLS.include?(kind) then "wall"
        elsif kind == "electric_line" && @include_networks && feature.properties.to_h["buried"] == false then "line"
        end
      end

      def plants
        today = @sun.moments.first.last
        @sun.growing[:plants].reject { _1[:draft] }.map do |row|
          sizes = @sun.moments.map do |_, date|
            size = Relief::GrowingPlants.size_at(row, target: date, today:)
            size && [ size[:height].round(1), size[:spread].round(1) ]
          end
          { id: row[:id], lng: row[:lng], lat: row[:lat], strata: row[:strata], existing: row[:existing] == true, sizes: }
        end
      end
  end
end

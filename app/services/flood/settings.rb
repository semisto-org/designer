module Flood
  # What a region publishes that a past storm can be replayed with (region
  # setting `flood`): nil where it does not publish enough.
  #
  #   gauges      the rain and river gauges (Providers::RiverGauges)
  #   streams     the official map of the streams: `category` and its
  #               `widths` (metres), `cover` and its values that mean
  #               `underground`, `names` and what a `canal` is called (a
  #               `navigable` one without a name is a canal too)
  #   cover       the land cover as a picture: `url`, and by class its colour
  #               there, what its soil drinks (mm/h), can hold (mm), how much
  #               it slows the water (Manning) and, where it is not the soil's usual
  #               `percolation_mm_h`, what it lets down once full (`deep`, mm/h); `unknown` and `water`
  #               name two of them, `built` those that
  #               are streets and houses
  #   soil        `free`: the share of what soils can hold that was still
  #               free when the storm began, `percolation_mm_h`
  #   thin_water  `under_m`: thinner than this, water goes through the grass and
  #               not over it, up to so many times `rougher`
  #   works       what is planted where in the « planted » scenario (Works)
  #   regenerated what the « regenerated » one changes and adds to it (Plan)
  #   partners    who helps a commune with it there: by key (their name and
  #               what they do are in the texts), their page: pairs, for jsonb keeps no order
  #   storms      by key: `from`, `hours`, `free`, `free_works`, `seen` (the polygons of what was
  #               flooded, Providers::MapShapes)
  class Settings
    Cover = Data.define(:index, :key, :colour, :rate, :storage, :roughness, :deep)

    def self.for(region)
      values = region&.setting(:flood)
      values.is_a?(Hash) && values.values_at("gauges", "streams", "cover", "storms").all?(&:present?) && Maquette::Settings.for(region) ? new(values) : nil
    end

    def initialize(values)
      @values = values
    end

    def storms = @values.fetch("storms")
    def storm(key) = storms.fetch(key)
    def gauges = @values.fetch("gauges")
    def streams = @values.fetch("streams")
    def cover_url = @values.dig("cover", "url")
    # The works of a scenario; nil where the region has none by that name.
    def works(scenario = "planted")
      case scenario
      when "planted" then @values["works"]
      when "regenerated" then @values["works"].merge(@values["regenerated"]) if @values.values_at("works", "regenerated").all?
      when "neighbours" then works("regenerated")&.merge("around" => true)
      end
    end
    def attribution = @values["attribution"]
    def partners = @values["partners"].to_h
    def percolation = @values.dig("soil", "percolation_mm_h") || 0.5
    # How the storm is told of water thinner than the grass is high.
    def thin_water = { thin_m: @values.dig("thin_water", "under_m") || 0.1, thin_rougher: @values.dig("thin_water", "rougher") || 1 }
    def stream_roughness = streams["roughness"] || 0.04

    # The share of the soils' room still free as a storm begins.
    def free_share(key) = storm(key)["free"] || @values.dig("soil", "free") || 1
    # The share of the works' own room (ponds, trenches, cisterns) it finds empty.
    def free_works(key) = storm(key)["free_works"] || 1

    # Where the picture shows no class; and the class of open water.
    def unknown_cover = cover_named(@values.dig("cover", "unknown")) || covers.first
    def water_cover = cover_named(@values.dig("cover", "water"))
    def built_covers = @values.dig("cover", "built").to_a.map { |key| cover_named(key) }

    def covers
      @covers ||= @values.dig("cover", "classes").each_with_index.map do |(key, values), index|
        Cover.new(index:, key:, colour: values.fetch("color"), rate: values.fetch("rate"), storage: values.fetch("storage"), roughness: values.fetch("roughness"), deep: values["deep"] || percolation)
      end
    end

    def cover_named(key) = covers.find { |cover| cover.key == key }
  end
end

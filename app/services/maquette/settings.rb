module Maquette
  # What a region publishes that a commune's detailed model can be made of
  # (region setting `model`): nil where it does not publish enough.
  #
  #   srid, cell_offset   the coordinates of the survey's grids, metres
  #   survey              areas (ArcGIS polygons and the field that names
  #                       them) and, per area, the terrain and surface archives
  #   buildings, waters   polygons of the official map (Providers::MapShapes);
  #                       waters may be left out
  #   photos              summer and spring image services, best first
  #   attribution
  class Settings
    class Unavailable < StandardError; end

    def self.for(region)
      values = region&.setting(:model)
      values.is_a?(Hash) && values["survey"].present? && values["buildings"].present? ? new(values) : nil
    end

    def initialize(values)
      @values = values
    end

    def srid = @values.fetch("srid")
    def cell_offset = @values.fetch("cell_offset", 0.0).to_f
    def buildings = @values.fetch("buildings")
    def waters = @values["waters"].presence
    def summer_photos = Array(@values.dig("photos", "summer"))
    def spring_photos = Array(@values.dig("photos", "spring"))
    def attribution = @values["attribution"]

    # The archives that hold a place: { terrain: url, surface: url }.
    def archives_at(lng, lat)
      areas = @values.dig("survey", "areas")
      Providers::GeoHttp.ensure_allowed!(areas.fetch("url"))
      json = Providers::GeoHttp.get_json("#{areas["url"]}/query", timeout: 20, params: {
        f: "json", where: "1=1", geometry: "#{lng},#{lat}", geometryType: "esriGeometryPoint", inSR: 4326, returnGeometry: false, outFields: areas["field"]
      })
      name = json.dig("features", 0, "attributes", areas["field"]).to_s
      found = @values.dig("survey", "archives", name) or raise Unavailable, "no survey for « #{name} »"
      { terrain: found.fetch("terrain"), surface: found.fetch("surface") }
    end
  end
end

require "test_helpers/maquette_test_helper"

# A small valley with its detailed model, one stream running east along its
# bottom, and the services a storm is replayed from.
module FloodTestHelper
  HYDRO = "https://hydrometrie.wallonie.be/services/KiWIS/KiWIS".freeze
  FROM = "2021-07-15T06:00:00+02:00".freeze
  # The mark a measured value would leave if it got out.
  MEASURED = 7.777
  FLOOD = {
    "gauges" => { "url" => HYDRO, "rain" => "rain.1h", "flow" => "flow.1h" },
    "streams" => { "url" => "#{MaquetteTestHelper::SPW}/streams/1", "category" => "CAT", "cover" => "SAV", "underground" => %w[V], "names" => %w[NAME], "canal" => "CANAL", "navigable" => "NA", "widths" => { "02" => 3 } },
    "cover" => {
      "url" => "#{MaquetteTestHelper::SPW}/cover", "unknown" => "grass", "water" => "water", "built" => %w[wood],
      "classes" => { "water" => { "color" => [ 36, 97, 247 ], "rate" => 0, "storage" => 0, "roughness" => 0.03 }, "grass" => { "color" => [ 233, 255, 190 ], "rate" => 10, "storage" => 20, "roughness" => 0.1 },
                     "wood" => { "color" => [ 40, 200, 40 ], "rate" => 50, "storage" => 80, "roughness" => 0.2, "deep" => 1 }, "crops" => { "color" => [ 255, 255, 155 ], "rate" => 6, "storage" => 16, "roughness" => 0.06 },
                     "house" => { "color" => [ 202, 15, 15 ], "rate" => 0, "storage" => 0, "roughness" => 0.1 } }
    },
    "soil" => { "percolation_mm_h" => 0.5 },
    "works" => { "on" => %w[crops grass], "clear_of" => %w[water house], "houses" => "house", "hedge_as" => "wood", "hedge_fall_m" => 1, "hedge_m3_per_m" => 0.3, "pond_every_ha" => 0.5, "pond_m3_per_ha" => 100 },
    "regenerated" => {
      "soils" => { "rate" => 1.5, "storage" => 2 },
      "maps" => {
        "fields" => { "url" => "#{MaquetteTestHelper::SPW}/fields/0", "kind_field" => "CROP", "meadow" => "Grass" },
        "valleys" => { "url" => "#{MaquetteTestHelper::SPW}/soils/2" }, "wet" => { "url" => "#{MaquetteTestHelper::SPW}/soils/2" }, "standing" => { "url" => "#{MaquetteTestHelper::SPW}/hedges/0" },
        "names" => { "url" => "#{MaquetteTestHelper::SPW}/names/0", "field" => "PLACE", "skip" => %w[ferme] }
      },
      "woods" => %w[wood], "paved" => %w[house],
      "valleys" => { "rise_m" => 2, "reach_m" => 30, "least_m" => 12, "brook_width_m" => 10, "brook_up" => 0.5, "roughness" => 0.15, "brook_roughness" => 0.1 },
      # A commune the size of a few fields: everything is smaller.
      "placing" => {
        "basins" => 3, "basin_km2_max" => 500, "basin_m3_ha" => 1, "basin_peak" => 0.5, "basin_flood" => 50, "basin_release" => 0.05, "basin_high" => 2, "basin_houses" => 0.05, "way_ha" => 5, "belt" => 400, "village_ha" => 0.2, "village" => 0.03,
        "garden_share" => 0, "forest_share" => 0.05, "orchard_share" => 0.1, "steep" => 0.2, "wood_ha" => 0.3, "link" => 1500, "edge" => 20, "row_ha" => 1, "town_mm" => 16, "homes_enough" => 0.1,
        "alley_share" => 0.1, "alley_ha_min" => 0.5, "alley_ha_max" => 12
      },
      "alleys" => { "headland_m" => 8, "flat" => 0.015, "rows" => [ [ 8, 5, "nut", "alder" ], [ 4, 3, "hazel" ], [ 3, 2.5, "berry" ], [ 8, 4.5, "fruit" ] ] },
      "food" => { "orchard" => [ 7_000, 70 ], "forest" => [ 1_000, 10 ], "alley_nuts" => [ 1_000, 20, "alley" ] }, "food_sources" => "A market gardener",
      # Its stream comes from far away.
      "pilots" => { "km2" => [ 0.02, 0.5 ], "inside" => 0.5, "foreign" => 1_000, "rise_m" => 0, "up_m" => 0, "summer" => { "mm" => 35, "hours" => 2, "free" => 0.5, "free_works" => 0.5 } }
    },
    "storms" => { "2021-07" => { "from" => FROM, "hours" => 4, "free" => 0.5, "seen" => { "url" => "#{MaquetteTestHelper::SPW}/seen/0" } } },
    "partners" => { "giser" => "https://example.org/giser" },
    "attribution" => "Sources des données : SPW"
  }.freeze
  REACH = 320
  # The stream runs in the middle of a cell of the storm (metres from the north).
  AXIS = REACH + 5

  # `size`: the commune's side, in degrees.
  def make_valley(team, size: 0.0016)
    model_region
    territory = make_territory(team, name: "Petit-Lieu", size:)
    territory.region.update!(settings: territory.region.settings.deep_merge("model" => { "buildings" => { "annexes" => %w[SHED] } }).merge("flood" => FLOOD))
    @cx, @cy = corner_of(territory)
    box = [ @cx - REACH + 0.5, @cy - REACH + 0.5, @cx + REACH + 0.5, @cy + REACH + 0.5 ]
    model = territory.create_model!(status: "ready", built_at: Time.current, metadata: { "frame" => box })
    model.terrain.attach(io: StringIO.new(valley_survey(box)), filename: "terrain.tif")
    territory
  end

  # 5 % down to the stream from both sides, 2 % on a bottom 40 m wide, 1 % down to the east; 2 cm a unit.
  def valley_survey(box)
    side = REACH * 2
    rows = Array.new(side) { |row| Array.new(side) { |col| ((100 + ([ (row - AXIS).abs - 20, 0 ].max * 0.05) + ([ (row - AXIS).abs, 20 ].min * 0.02) - (col * 0.01)) * 50).round } }
    Dir.mktmpdir do |dir|
      File.binwrite(File.join(dir, "a.raw"), rows.flatten.pack("v*"))
      File.write(File.join(dir, "a.vrt"), <<~XML)
        <VRTDataset rasterXSize="#{side}" rasterYSize="#{side}"><SRS>EPSG:#{MaquetteTestHelper::SRID}</SRS><GeoTransform>#{box[0]}, 1, 0, #{box[3]}, 0, -1</GeoTransform>
        <VRTRasterBand dataType="UInt16" band="1" subClass="VRTRawRasterBand"><SourceFilename relativeToVRT="1">a.raw</SourceFilename>
        <ImageOffset>0</ImageOffset><PixelOffset>2</PixelOffset><LineOffset>#{side * 2}</LineOffset><ByteOrder>LSB</ByteOrder></VRTRasterBand></VRTDataset>
      XML
      Maquette::Gdal.run("gdal_translate", "-q", File.join(dir, "a.vrt"), File.join(dir, "a.tif"))
      File.binread(File.join(dir, "a.tif"))
    end
  end

  # A house by the stream downhill, its shed beside it.
  def stub_storm(rain: [ 30, 30, 0, 0 ])
    stub_shapes("buildings/11", [ [ "HOUSE", 104, 116, 9, 2 ], [ "SHED", 120, 128, 9, 2 ] ].each_with_index.map { |(kind, *sides), k| { attributes: { OBJECTID: k + 1, KIND: kind }, geometry: { rings: [ ring(*sides) ] } } })
    stub_shapes("streams/1", [ { attributes: { OBJECTID: 1, CAT: "02", SAV: "A", NAME: "RY" }, geometry: { paths: [ [ [ @cx - 3000, @cy ], [ @cx, @cy ], [ @cx + 3000, @cy ] ] ] } } ])
    stub_shapes("seen/0", [ { attributes: { OBJECTID: 1 }, geometry: { rings: [ [ [ @cx, @cy - 15 ], [ @cx, @cy + 15 ], [ @cx + 60, @cy + 15 ], [ @cx + 60, @cy - 15 ], [ @cx, @cy - 15 ] ] ] } } ])
    stub_request(:get, "#{MaquetteTestHelper::SPW}/cover/export").with(query: hash_including({})).to_return do |request|
      width, height = Rack::Utils.parse_query(request.uri.query)["size"].split(",").map(&:to_i)
      { body: plain(width, height, [ 233, 255, 190 ]), headers: { "Content-Type" => "image/png" } }
    end
    # Flat land at 100 m all around.
    stub_request(:get, %r{\Ahttps://elevation-tiles-prod\.s3\.amazonaws\.com/terrarium/12/}).to_return(body: plain(256, 256, [ 128, 100, 0 ]), headers: { "Content-Type" => "image/png" })
    stub_gauges(rain)
  end

  # The valley as a team would read it: two woods on the northern slope,
  # houses by the stream downhill, five fields and a wet bottom.
  def stub_countryside
    side = REACH / 5
    picture = Vips::Image.new_from_buffer(plain(side, side, [ 233, 255, 190 ]), "").extract_band(0, n: 3).copy(interpretation: :srgb)
    { [ -230, -10, 180, 40 ] => "crops", [ 0, 180, 180, 40 ] => "crops", [ -230, -10, -40, -180 ] => "crops", [ -300, -230, 300, 180 ] => "wood", [ 230, 300, 300, 180 ] => "wood", [ 100, 150, 20, -20 ] => "house" }.each do |(west, east, north, south), kind|
      picture = picture.draw_rect(FLOOD.dig("cover", "classes", kind, "color"), (REACH + west) / 10, (REACH - north) / 10, (east - west) / 10, (north - south) / 10, fill: true)
    end
    stub_request(:get, "#{MaquetteTestHelper::SPW}/cover/export").with(query: hash_including({})).to_return(body: picture.pngsave_buffer, headers: { "Content-Type" => "image/png" })
    fields = [ [ "Wheat", -230, -10, 180, 40 ], [ "Wheat", 0, 180, 180, 40 ], [ "Wheat", -230, -125, -40, -180 ], [ "Wheat", -115, -10, -40, -180 ], [ "Grass", 0, 180, -40, -180 ] ]
    stub_shapes("fields/0", fields.each_with_index.map { |(crop, *sides), k| { attributes: { OBJECTID: k + 1, CROP: crop }, geometry: { rings: [ ring(*sides) ] } } })
    stub_shapes("soils/2", [ { attributes: { OBJECTID: 1 }, geometry: { rings: [ ring(-310, 310, 30, -30) ] } } ])
    stub_shapes("hedges/0", [])
    stub_shapes("names/0", [ [ "Ferme du Fond", 100, 10 ], [ "Le Fond", 60, 60 ] ].each_with_index.map { |(place, x, y), k| { attributes: { OBJECTID: k + 1, PLACE: place }, geometry: { x: @cx + x, y: @cy + y } } })
  end

  # The whole valley, for a commune.
  def valley_boundary
    { "type" => "Polygon", "coordinates" => [ Flood::Places.transform(ring(-300, 300, 300, -300), MaquetteTestHelper::SRID, 4326) ] }
  end

  def stub_gauges(rain)
    lng, lat = Flood::Places.transform([ [ @cx + 1500, @cy ] ], MaquetteTestHelper::SRID, 4326).first
    stub_request(:get, HYDRO).with(query: hash_including("request" => "getStationList"))
      .to_return(body: [ %w[station_no station_name station_latitude station_longitude CATCHMENT_SIZE river_name], [ "L1", "PETIT-LIEU", lat.to_s, lng.to_s, "20,5", "Ry" ], [ "P1", "Pluie", lat.to_s, lng.to_s, "", "" ] ].to_json)
    stub_request(:get, HYDRO).with(query: hash_including("request" => "getTimeseriesList", "ts_name" => "rain.1h")).to_return(body: [ %w[station_no ts_id], %w[P1 11] ].to_json)
    stub_request(:get, HYDRO).with(query: hash_including("request" => "getTimeseriesList", "ts_name" => "flow.1h")).to_return(body: [ %w[station_no ts_id], %w[L1 12] ].to_json)
    from = Time.iso8601(FROM)
    stub_request(:get, HYDRO).with(query: hash_including("request" => "getTimeseriesValues", "ts_id" => "11"))
      .to_return(body: [ { ts_id: "11", data: rain.each_with_index.map { |mm, h| [ (from + h.hours).iso8601, mm ] } } ].to_json)
    stub_request(:get, HYDRO).with(query: hash_including("request" => "getTimeseriesValues", "ts_id" => "12"))
      .to_return(body: [ { ts_id: "12", data: (-24..4).map { |h| [ (from + h.hours).iso8601, h.positive? ? MEASURED : 1 ] } } ].to_json)
  end

  private
    # Clockwise, in metres from the middle of the valley.
    def ring(west, east, north, south) = [ [ west, south ], [ west, north ], [ east, north ], [ east, south ], [ west, south ] ].map { |x, y| [ @cx + x, @cy + y ] }

    def stub_shapes(layer, features)
      stub_request(:get, "#{MaquetteTestHelper::SPW}/#{layer}/query").with(query: hash_including({})).to_return(body: { features: }.to_json, headers: { "Content-Type" => "application/json" })
    end

    def plain(width, height, colour)
      Vips::Image.black(width, height).bandjoin([ 0, 0 ]).linear([ 1, 1, 1 ], colour).cast(:uchar).copy(interpretation: :srgb).pngsave_buffer
    end
end

ActiveSupport::TestCase.include FloodTestHelper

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
                     "wood" => { "color" => [ 40, 200, 40 ], "rate" => 50, "storage" => 80, "roughness" => 0.2 } }
    },
    "soil" => { "percolation_mm_h" => 0.5 },
    "works" => { "on" => %w[grass grass], "clear_of" => %w[water], "houses" => "water", "hedge_as" => "wood", "hedge_fall_m" => 1, "hedge_m3_per_m" => 0.3, "pond_every_ha" => 0.5, "pond_m3_per_ha" => 100 },
    "regenerated" => { "soils" => { "rate" => 1.5, "storage" => 2 }, "banks" => { "rise_m" => 2, "reach_m" => 30, "brook_width_m" => 10, "roughness" => 0.15, "brook_roughness" => 0.1 } },
    "storms" => { "2021-07" => { "from" => FROM, "hours" => 4, "free" => 0.5, "seen" => { "url" => "#{MaquetteTestHelper::SPW}/seen/0" } } },
    "attribution" => "Sources des données : SPW"
  }.freeze
  REACH = 320

  # `size`: the commune's side, in degrees.
  def make_valley(team, size: 0.0016)
    model_region
    territory = make_territory(team, name: "Petit-Lieu", size:)
    territory.region.update!(settings: territory.region.settings.merge("flood" => FLOOD))
    @cx, @cy = corner_of(territory)
    box = [ @cx - REACH + 0.5, @cy - REACH + 0.5, @cx + REACH + 0.5, @cy + REACH + 0.5 ]
    model = territory.create_model!(status: "ready", built_at: Time.current, metadata: { "frame" => box })
    model.terrain.attach(io: StringIO.new(valley_survey(box)), filename: "terrain.tif")
    territory
  end

  # 5 % down to the stream from both sides, 1 % down to the east; 2 cm a unit.
  def valley_survey(box)
    side = REACH * 2
    rows = Array.new(side) { |row| Array.new(side) { |col| ((100 + ((row - REACH).abs * 0.05) - (col * 0.01)) * 50).round } }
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

  def stub_storm(rain: [ 30, 30, 0, 0 ])
    stub_shapes("streams/1", [ { attributes: { OBJECTID: 1, CAT: "02", SAV: "A", NAME: "RY" }, geometry: { paths: [ [ [ @cx - 3000, @cy ], [ @cx + 3000, @cy ] ] ] } } ])
    stub_shapes("seen/0", [ { attributes: { OBJECTID: 1 }, geometry: { rings: [ [ [ @cx, @cy - 15 ], [ @cx, @cy + 15 ], [ @cx + 60, @cy + 15 ], [ @cx + 60, @cy - 15 ], [ @cx, @cy - 15 ] ] ] } } ])
    stub_request(:get, "#{MaquetteTestHelper::SPW}/cover/export").with(query: hash_including({})).to_return do |request|
      width, height = Rack::Utils.parse_query(request.uri.query)["size"].split(",").map(&:to_i)
      { body: plain(width, height, [ 233, 255, 190 ]), headers: { "Content-Type" => "image/png" } }
    end
    # Flat land at 100 m all around.
    stub_request(:get, %r{\Ahttps://elevation-tiles-prod\.s3\.amazonaws\.com/terrarium/12/}).to_return(body: plain(256, 256, [ 128, 100, 0 ]), headers: { "Content-Type" => "image/png" })
    stub_gauges(rain)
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
    def stub_shapes(layer, features)
      stub_request(:get, "#{MaquetteTestHelper::SPW}/#{layer}/query").with(query: hash_including({})).to_return(body: { features: }.to_json, headers: { "Content-Type" => "application/json" })
    end

    def plain(width, height, colour)
      Vips::Image.black(width, height).bandjoin([ 0, 0 ]).linear([ 1, 1, 1 ], colour).cast(:uchar).copy(interpretation: :srgb).pngsave_buffer
    end
end

ActiveSupport::TestCase.include FloodTestHelper

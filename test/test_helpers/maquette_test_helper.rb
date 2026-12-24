require "zip"

# A small commune to build a detailed model of: a slope falling south, one
# house with two roof slopes, one oak, one pond, and the services that would give them.
module MaquetteTestHelper
  SPW = "https://geoservices.wallonie.be".freeze
  SRID = 3812
  SETTINGS = {
    "srid" => SRID, "cell_offset" => 0.5,
    "survey" => {
      "areas" => { "url" => "#{SPW}/provinces/1", "field" => "NAME" },
      "archives" => { "Namur" => { "terrain" => "#{SPW}/terrain.zip", "surface" => "#{SPW}/surface.zip" } }
    },
    "buildings" => { "url" => "#{SPW}/buildings/11", "kind_field" => "KIND" },
    "waters" => { "url" => "#{SPW}/waters/30" },
    "photos" => { "summer" => [ "#{SPW}/summer" ], "spring" => [ "#{SPW}/spring" ] },
    "attribution" => "© SPW"
  }.freeze

  def model_region
    regions(:wallonia).tap { |region| region.update!(settings: (region.settings || {}).merge("model" => SETTINGS)) }
  end

  # A square of about 120 m a side, and its corner in the survey's metres.
  def make_small_commune(team)
    model_region
    make_territory(team, name: "Petit-Lieu", size: 0.0016)
  end

  def corner_of(territory)
    text = Territory.connection.select_value(Territory.sanitize_sql([ "SELECT ST_AsGeoJSON(ST_Transform(ST_SetSRID(ST_Centroid(boundary), 4326), ?)) FROM territories WHERE id = ?", SRID, territory.id ]))
    JSON.parse(text)["coordinates"].map(&:round)
  end

  # The land at a point: 100 m high, falling 5 % southwards.
  def land_at(y, middle) = 100 + ((y - middle) * 0.05)

  # What the survey saw on top: the house (12 × 8 m around the middle, eaves
  # at 5 m, ridge at 8 m, along x) and an oak 12 m tall, 30 m east of it.
  def height_at(dx, dy)
    return 8 - (dy.abs * 0.75) if dx.abs <= 6 && dy.abs <= 4

    oak = Math.hypot(dx - 30, dy)
    oak < 4 ? 12 - (oak * oak * 0.35) : 0
  end

  def footprint(cx, cy)
    [ [ cx - 6, cy - 4 ], [ cx - 6, cy + 4 ], [ cx + 6, cy + 4 ], [ cx + 6, cy - 4 ], [ cx - 6, cy - 4 ] ]
  end

  # 20 × 10 m, west of the house.
  def pond(cx, cy)
    [ [ cx - 40, cy - 5 ], [ cx - 40, cy + 5 ], [ cx - 20, cy + 5 ], [ cx - 20, cy - 5 ], [ cx - 40, cy - 5 ] ]
  end

  # A zipped BigTIFF, laid out like the region's (LZW, full-width strips).
  def survey_zip(cx, cy, reach: 700)
    cols = rows = reach * 2
    west = cx - reach + 0.5
    north = cy + reach + 0.5
    values = Array.new(rows) { |row| y = north - row - 0.5; Array.new(cols) { |col| yield(west + col + 0.5, y) } }
    Dir.mktmpdir do |dir|
      raw = File.join(dir, "a.raw")
      File.binwrite(raw, values.flatten.pack("e*"))
      File.write(File.join(dir, "a.vrt"), <<~XML)
        <VRTDataset rasterXSize="#{cols}" rasterYSize="#{rows}"><SRS>EPSG:#{SRID}</SRS><GeoTransform>#{west}, 1, 0, #{north}, 0, -1</GeoTransform>
        <VRTRasterBand dataType="Float32" band="1" subClass="VRTRawRasterBand"><NoDataValue>-9999</NoDataValue><SourceFilename relativeToVRT="0">#{raw}</SourceFilename>
        <ImageOffset>0</ImageOffset><PixelOffset>4</PixelOffset><LineOffset>#{cols * 4}</LineOffset><ByteOrder>LSB</ByteOrder></VRTRasterBand></VRTDataset>
      XML
      tif = File.join(dir, "a.tif")
      Maquette::Gdal.run("gdal_translate", "-q", "-co", "BIGTIFF=YES", "-co", "COMPRESS=LZW", "-co", "BLOCKYSIZE=9", File.join(dir, "a.vrt"), tif)
      Zip::OutputStream.write_buffer do |zip|
        entry = Zip::Entry.new("", "relief.tif")
        zip.put_next_entry(entry)
        zip.write(File.binread(tif))
      end.string
    end
  end

  # Every service a build asks, answering for this small commune.
  def stub_survey(cx, cy)
    json = { "Content-Type" => "application/json" }
    stub_request(:get, "#{SPW}/provinces/1/query").with(query: hash_including({})).to_return(body: { features: [ { attributes: { NAME: "Namur" } } ] }.to_json, headers: json)
    @terrain_zip = stub_request(:get, "#{SPW}/terrain.zip").to_return(body: survey_zip(cx, cy) { |_x, y| land_at(y, cy) })
    @surface_zip = stub_request(:get, "#{SPW}/surface.zip").to_return(body: survey_zip(cx, cy) { |x, y| land_at(y, cy) + height_at(x - cx, y - cy) })
    stub_request(:get, "#{SPW}/buildings/11/query").with(query: hash_including({}))
      .to_return(body: { features: [ { attributes: { OBJECTID: 7, KIND: "BAT" }, geometry: { rings: [ footprint(cx, cy) ] } } ] }.to_json, headers: json)
    stub_request(:get, "#{SPW}/waters/30/query").with(query: hash_including({}))
      .to_return(body: { features: [ { attributes: { OBJECTID: 3 }, geometry: { rings: [ pond(cx, cy) ] } } ] }.to_json, headers: json)
    { "summer" => [ 90, 120, 60 ], "spring" => [ 120, 110, 100 ] }.each do |season, colour|
      stub_request(:get, "#{SPW}/#{season}/export").with(query: hash_including({})).to_return do |request|
        width, height = Rack::Utils.parse_query(request.uri.query)["size"].split(",").map(&:to_i)
        image = Vips::Image.black(width, height).bandjoin([ 0, 0 ]).linear([ 1, 1, 1 ], colour).cast(:uchar).copy(interpretation: :srgb)
        { body: image.jpegsave_buffer, headers: { "Content-Type" => "image/jpeg" } }
      end
    end
  end
end

ActiveSupport::TestCase.include MaquetteTestHelper

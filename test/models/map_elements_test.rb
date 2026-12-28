require "test_helper"

class MapElementsTest < ActiveSupport::TestCase
  def feature(**attrs)
    maps(:ahinvaux).features.new({ layer: "water", kind: "pond", geometry: square(size: 0.0001) }.merge(attrs))
  end

  test "the library covers every design layer but plants, with unique kinds" do
    assert_equal %w[existing water access structures animals networks drawings notes], MapElements.layers
    assert_empty MapElements.kinds_for("plants")
    assert_empty MapElements.kinds_for("drawings"), "zones and lines are generic kinds"
    assert_includes MapElements.kinds_for("water"), "pond"
    assert_includes MapElements.kinds_for("networks"), "water_pipe"
    assert_equal "water", MapElements.find("swale").layer
  end

  test "a dashed line repeats over at least its own width, or MapLibre draws nothing" do
    YAML.load_file(MapElements::SOURCE)["layers"].each_value do |layer|
      layer["elements"].each do |kind, spec|
        dash = spec.dig("line", "dash") or next
        assert_operator dash.sum, :>=, 1, kind
      end
    end
  end

  test "every kind, field and option has a French label" do
    MapElements.elements.each_value do |element|
      assert I18n.exists?("editor.kinds.#{element.kind}", :fr), "missing label for #{element.kind}"
      element.fields.each do |field|
        assert I18n.exists?("drawing.fields.#{field.key}", :fr), "missing field label #{field.key}"
        field.options.each do |option|
          assert I18n.exists?("drawing.options.#{field.key}.#{option}", :fr), "missing option label #{field.key}.#{option}"
        end
      end
    end
  end

  test "every element one can pick is in exactly one family of the library, and says what it is for in both languages" do
    families = MapElements.catalog["families"]
    sources = families.flat_map { _1["from"] }
    MapElements.elements.each_value.select(&:pickable).each do |element|
      homes = sources.count { |source| source == element.layer || source == "#{element.layer}.#{element.group}" }
      assert_equal 1, homes, "#{element.kind} is in #{homes} families"
      %i[fr nl].each do |locale|
        assert I18n.exists?("element_guides.#{element.layer}.#{element.kind}.what", locale), "#{locale}: nothing says what #{element.kind} is for"
      end
    end
    families.each do |family|
      %w[families family_hints].each { |area| %i[fr nl].each { |locale| assert I18n.exists?("drawing.#{area}.#{family["key"]}", locale), "#{locale}: #{area}.#{family["key"]}" } }
    end
  end

  test "an element drawn at its size has the fields that give it, and the side it faces" do
    kinds = MapElements.footprint_kinds
    assert_includes kinds, "bench"
    kinds.each do |kind|
      element = MapElements.find(kind)
      assert_equal %w[Point], element.geometries, kind
      sizes = { "disc" => %w[diameter_m], "tank" => %w[capacity_l rotation_deg] }.fetch(element.footprint, %w[length_m width_m rotation_deg])
      sizes.each { |key| assert element.field(key) && element.defaults[key], "#{kind} has no #{key}" }
    end
    bench = ->(props) { feature(layer: "structures", kind: "bench", geometry: { "type" => "Point", "coordinates" => [ 4.9, 50.34 ] }, properties: props) }
    assert bench.({ "bench_type" => "log", "rotation_deg" => 90 }).valid?
    assert_not bench.({ "rotation_deg" => 400 }).valid?
    assert_not bench.({ "bench_type" => "throne" }).valid?
  end

  test "a gas tank says its capacity and the day it was installed" do
    tank = ->(props) { feature(layer: "networks", kind: "gas_tank", geometry: { "type" => "Point", "coordinates" => [ 4.9, 50.34 ] }, properties: props) }
    assert tank.({ "tank_type" => "buried", "capacity_l" => 2750, "installed_on" => "2019-05-14" }).valid?
    [ "2019-02-30", "14/05/2019", "2019", 2019 ].each { |day| assert_not tank.({ "installed_on" => day }).valid?, day.to_s }
    assert_not tank.({ "tank_type" => "ibc" }).valid?
  end

  test "a building's roof for the 3D view: shape, gutters, ridge and side, the old « En pente » still valid" do
    house = { "type" => "Polygon", "coordinates" => [ [ [ 4.9, 50.34 ], [ 4.9002, 50.34 ], [ 4.9002, 50.3401 ], [ 4.9, 50.3401 ], [ 4.9, 50.34 ] ] ] }
    building = ->(props) { maps(:ahinvaux).features.new(layer: "existing", kind: "building", geometry: house, properties: props) }
    %w[pitched hip shed flat green].each do |roof|
      assert building.({ "roof" => roof, "height_m" => 9, "eaves_m" => 5.5, "ridge" => "short", "roof_flip" => true }).valid?, roof
    end
    assert_not building.({ "roof" => "dome" }).valid?
    assert_not building.({ "ridge" => "diagonal" }).valid?
    assert_not building.({ "eaves_m" => 120 }).valid?
    shed = maps(:ahinvaux).features.new(layer: "structures", kind: "shed", geometry: house, properties: { "roof" => "shed", "height_m" => 2.4, "eaves_m" => 1.9 })
    assert shed.valid?, shed.errors.full_messages.to_sentence
  end

  test "a pump and its irrigation line live in the water layer, not in the hidden networks" do
    # Clémence's test (October 2026): she wanted to place a pump and its watering.
    pump = feature(kind: "pump", geometry: { "type" => "Point", "coordinates" => [ 4.9, 50.34 ] }, properties: { "pump_power" => "solar", "head_m" => 4 })
    assert pump.valid?, pump.errors.full_messages.to_sentence
    line = feature(kind: "irrigation_line", geometry: { "type" => "LineString", "coordinates" => [ [ 4.9, 50.34 ], [ 4.9005, 50.3402 ] ] },
                   properties: { "irrigation_type" => "drip", "emitter_spacing_cm" => 30 })
    assert line.valid?, line.errors.full_messages.to_sentence
    assert_not feature(kind: "pump", geometry: { "type" => "Point", "coordinates" => [ 4.9, 50.34 ] }, properties: { "pump_power" => "nuclear" }).valid?
  end

  test "a pontoon is a walkway from the bank or a deck, in each shape the toolbar offers" do
    line = { "type" => "LineString", "coordinates" => [ [ 4.9, 50.34 ], [ 4.9001, 50.34 ] ] }
    pontoon = ->(geometry, props) { feature(layer: "structures", kind: "pontoon", geometry:, properties: MapElements.defaults_for("pontoon").merge(props)) }
    forms = MapElements.catalog.dig("layers", "structures", "elements", "pontoon", "forms")
    assert_equal %w[walkway platform deck], forms.map { _1["key"] }
    forms.each do |form|
      drawn = pontoon.(form["geometry"] == "Polygon" ? square(size: 0.0001) : line, form["properties"].to_h)
      assert drawn.valid?, "#{form["key"]}: #{drawn.errors.full_messages.to_sentence}"
      %i[fr nl].each { |locale| assert I18n.exists?("drawing.forms.pontoon.#{form["key"]}", locale), "#{locale}: #{form["key"]}" }
    end
    assert_not pontoon.(line, { "wood" => "steel" }).valid?
    assert_not feature(layer: "structures", kind: "pontoon", geometry: { "type" => "Point", "coordinates" => [ 4.9, 50.34 ] }).valid?
  end

  test "a sector is an arc of the notes layer with a known type" do
    arc = { "type" => "LineString", "coordinates" => [ [ 4.9, 50.341 ], [ 4.901, 50.3405 ], [ 4.9012, 50.34 ] ] }
    sector = maps(:ahinvaux).features.new(layer: "notes", kind: "sector", geometry: arc, properties: { "sector_type" => "wind" })
    assert sector.valid?, sector.errors.full_messages.to_sentence
    sector.properties = { "sector_type" => "tornado" }
    assert_not sector.valid?
    assert_not MapElements.find("sector").pickable
  end

  test "every kind has a geometry, an icon and a colour, and valid defaults" do
    MapElements.catalog["layers"].each do |layer, config|
      assert_match(/\A#\h{6}\z/, config["color"], layer)
      config["elements"].each do |kind, spec|
        assert spec["icon"].present?, kind
        assert_match(/\A#\h{6}\z/, spec["color"], kind)
        Array(spec["geometry"]).each { |g| assert_includes %w[Point LineString Polygon MultiLineString], g }
        geometry = { "Point" => point, "LineString" => { "type" => "LineString", "coordinates" => [ [ 4.9, 50.34 ], [ 4.9001, 50.3401 ] ] }, "Polygon" => square(size: 0.0001) }[Array(spec["geometry"]).first]
        record = maps(:ahinvaux).features.new(layer:, kind:, geometry:)
        assert record.valid?, "#{kind}: #{record.errors.full_messages.to_sentence}"
      end
    end
  end

  test "a pond's overflow pipe belongs to the water layer, buried by default, with arrows" do
    pipe = maps(:ahinvaux).features.create!(layer: "water", kind: "overflow_pipe",
      geometry: { "type" => "LineString", "coordinates" => [ [ 4.9, 50.34 ], [ 4.9003, 50.3402 ] ] })
    assert_equal true, pipe.properties["buried"]
    assert_equal 100, pipe.properties["diameter_mm"]
    assert MapElements.catalog.dig("layers", "water", "elements", "overflow_pipe", "line", "arrows")
  end

  test "a known kind gets its default properties on creation" do
    pond = feature
    assert pond.save
    assert_equal 1, pond.properties["depth_m"]
    assert_equal "wildlife", pond.properties["purpose"]

    custom = feature(properties: { "depth_m" => 2.5 })
    custom.save!
    assert_equal 2.5, custom.properties["depth_m"]
  end

  test "a known kind must keep its layer and geometry type" do
    misplaced = feature(layer: "structures")
    assert_not misplaced.valid?
    assert misplaced.errors.of_kind?(:base, :element_layer)
    assert_includes misplaced.errors.full_messages.to_sentence, "couche « Eau »"

    as_point = feature(geometry: point)
    assert_not as_point.valid?
    assert as_point.errors.of_kind?(:base, :element_geometry)
    assert_includes as_point.errors.full_messages.to_sentence, "une surface"
  end

  test "properties are checked against the kind's fields" do
    assert_not feature(properties: { "depth_m" => 12 }).valid?
    assert_not feature(properties: { "depth_m" => "deep" }).valid?
    assert_not feature(properties: { "liner" => "plastic" }).valid?
    assert feature(properties: { "liner" => "concrete" }).valid?
    assert feature(properties: { "liner" => "epdm", "depth_m" => 0.8, "free_note" => "kept" }).valid?
    assert feature(properties: { "depth_m" => nil }).valid?

    paddock = maps(:ahinvaux).features.new(layer: "animals", kind: "paddock", geometry: square, properties: { "headcount" => 2.5 })
    assert_not paddock.valid?
    assert_includes paddock.errors.full_messages.to_sentence, "Effectif"

    tree = maps(:ahinvaux).features.new(layer: "existing", kind: "existing_tree", geometry: point, properties: { "keep" => "yes" })
    assert_not tree.valid?
  end

  test "a sketch is one or several strokes" do
    strokes = { "type" => "MultiLineString", "coordinates" => [ [ [ 4.9, 50.34 ], [ 4.901, 50.34 ] ], [ [ 4.9, 50.341 ], [ 4.901, 50.341 ] ] ] }
    assert maps(:ahinvaux).features.new(layer: "notes", kind: "sketch", geometry: strokes).valid?
    assert_not maps(:ahinvaux).features.new(layer: "notes", kind: "sketch", geometry: square).valid?
  end

  test "measures accept lines and areas" do
    line = { "type" => "LineString", "coordinates" => [ [ 4.9, 50.34 ], [ 4.901, 50.34 ] ] }
    assert maps(:ahinvaux).features.new(layer: "notes", kind: "measure", geometry: line, properties: { "length_m" => 71.2 }).valid?
    assert maps(:ahinvaux).features.new(layer: "notes", kind: "measure", geometry: square).valid?
  end

  test "kinds owned by other modules pass through, if well formed" do
    assert maps(:ahinvaux).features.new(layer: "plants", kind: "patch", geometry: square).valid?
    assert maps(:ahinvaux).features.new(layer: "existing", kind: "zone", geometry: square).valid?
    bad = maps(:ahinvaux).features.new(layer: "plants", kind: "Not a kind!", geometry: square)
    assert_not bad.valid?
    assert bad.errors.of_kind?(:base, :element_kind_format)
  end

  test "every water element has its guide, without a price, in French and Dutch" do
    %i[fr nl].each do |locale|
      MapElements.kinds_for("water").each do |kind|
        guide = I18n.t("element_guides.water.#{kind}", locale:, default: nil)
        assert guide.is_a?(Hash), "#{locale}: no guide for #{kind}"
        assert_equal %i[example what when], guide.keys.sort, "#{locale}: #{kind}"
        refute_match(/€|\beuros?\b/i, guide.values.join(" "), "#{locale}: #{kind} names a price")
      end
    end
  end
end

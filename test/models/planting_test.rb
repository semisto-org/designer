require "test_helper"

# Palette, patches, quantities, plant list and coherence alerts of a map.
class PlantingTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    regions(:wallonia).update!(settings: { "climate" => { "hardiness_zone" => 7 } })
    # ≈ 316 m² (0.0002° square at 50.34° N)
    @patch = @map.features.create!(layer: "plants", kind: "patch", name: "Lisière", geometry: square(lng: 4.904, lat: 50.3395, size: 0.0002))
  end

  test "the site's hardiness comes from the climate at the map, else from the region" do
    assert_equal 7, @map.hardiness_zone
    data = { zone: { number: 6 }, normals: { extreme_min_c: -21.0 } }
    climate = Object.new
    climate.define_singleton_method(:current_normals) { |_point| Providers::Climate::Result.ok(data, provider: "static") }
    original = Providers::Climate.method(:for)
    Providers::Climate.define_singleton_method(:for) { |*| climate }
    map = Map.find(@map.id)
    assert_equal 6, map.hardiness_zone
    assert_equal(-21.0, map.min_temperature_c)
  ensure
    Providers::Climate.define_singleton_method(:for, original) if original
  end

  def plant!(species, variety: nil, lng: 4.906, lat: 50.341, planted_on: nil)
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng:, lat:),
                          properties: { "species_id" => species.id, "variety_id" => variety&.id, "planted_on" => planted_on }.compact)
  end

  test "plant features validate species, variety and planted date" do
    plant = plant!(plant_species(:apple), variety: plant_varieties(:reinette), planted_on: "2026-03-01")
    assert_equal plant_species(:apple).id, plant.plant_species_id
    assert_equal Date.new(2026, 3, 1), plant.planted_on

    wrong_variety = @map.features.new(layer: "plants", kind: "plant", geometry: point,
                                      properties: { "species_id" => plant_species(:alder).id, "variety_id" => plant_varieties(:reinette).id })
    assert_not wrong_variety.valid?
    future = @map.features.new(layer: "plants", kind: "plant", geometry: point,
                               properties: { "species_id" => plant_species(:alder).id, "planted_on" => (Date.current + 2).iso8601 })
    assert_not future.valid?
    polygon_plant = @map.features.new(layer: "plants", kind: "plant", geometry: square)
    assert_not polygon_plant.valid?
    bad_exposure = @map.features.new(layer: "plants", kind: "patch", geometry: square, properties: { "exposure" => "moon" })
    assert_not bad_exposure.valid?
  end

  test "a hedge that says its species counts them in turn in the palette; the others keep their plain count" do
    line = ->(lat) { { type: "LineString", coordinates: [ [ 4.9040, lat ], [ 4.9054, lat ] ] } }
    plain = @map.features.create!(layer: "structures", kind: "hedge", geometry: line.(50.3410), properties: { "rows" => 1, "spacing_m" => 1 })
    mixed = @map.features.create!(layer: "structures", kind: "hedge", geometry: line.(50.3412), properties: { "rows" => 1, "spacing_m" => 2 })
    count = HedgePlants.for([ mixed ])[:plants]
    assert_operator count, :>, 20
    @map.palette_items.create!(species: plant_species(:alder), role: "hedge")
    [ :apple, :alder, :comfrey ].each { |key| mixed.patch_items.create!(species: plant_species(key)) }

    assert_equal [ 7, 7, 6 ], HedgePlants.in_turn(20, 3)
    quantities = PlantedQuantities.for(@map)
    said = [ :apple, :alder, :comfrey ].map { |key| quantities.planned_for([ plant_species(key).id, nil ]) }
    assert_equal HedgePlants.in_turn(count, 3), said
    assert_equal count, quantities.total
    assert_equal [ @patch.id ], quantities.patches.map { _1.feature.id }, "the patches stay the patches"
    assert_equal({ hedges: 1, plants: HedgePlants.for([ plain ])[:plants] }, HedgePlants.for([ plain, mixed ]), "never counted twice")

    state = PlantingState.new(@map).as_json
    assert_equal [ mixed.id.to_s ], state[:hedges].keys
    assert_equal [ count, said ], [ state[:hedges][mixed.id.to_s][:total], state[:hedges][mixed.id.to_s][:items].map { _1[:quantity] } ]
    assert_equal said.second, state[:palette].first[:planned]
    looks = Relief::GrowingPlants.new(@map).as_json[:hedges].to_h { [ _1[:id], _1[:looks].map { |look| look[:speciesId] } ] }
    assert_equal [ plant_species(:alder).id ], looks[plain.id], "the palette's hedge species"
    assert_equal [ :apple, :alder, :comfrey ].map { plant_species(_1).id }, looks[mixed.id]

    pond = @map.features.create!(layer: "water", kind: "pond", geometry: square(lng: 4.905, lat: 50.3405, size: 0.0001))
    assert_not pond.patch_items.new(species: plant_species(:apple)).valid?
  end

  test "a planting date can be known to the day, to the year, or not at all" do
    plant = plant!(plant_species(:apple), planted_on: "2015-01-01")
    plant.update!(properties: plant.properties.merge("planted_on_precision" => "year"))
    assert_equal "year", plant.planted_on_precision
    assert_equal Date.new(2015, 1, 1), plant.known_planted_on

    plant.update!(properties: plant.properties.merge("planted_on_precision" => "unknown"))
    assert plant.planted?, "still in the ground"
    assert_nil plant.known_planted_on

    plant.update!(properties: plant.properties.merge("planted_on" => nil))
    assert_not plant.planted?
    assert_not plant.properties.key?("planted_on_precision"), "no precision without a date"

    plant.properties = plant.properties.merge("planted_on" => "2015-01-01", "planted_on_precision" => "decade")
    assert_not plant.valid?
  end

  test "a plant is left free, or kept as a pollard or a coppice" do
    plant = plant!(plant_species(:alder))
    assert_nil plant.plant_training
    plant.update!(properties: plant.properties.merge("training" => "coppice"))
    assert_equal "coppice", plant.reload.plant_training
    plant.update!(properties: plant.properties.merge("training" => "free"))
    assert_not plant.reload.properties.key?("training"), "free is the default, kept as no key"
    plant.properties = plant.properties.merge("training" => "topiary")
    assert_not plant.valid?
  end

  test "a tree kept by pruning notes its size, an espalier the direction of its wires, and a free tree neither" do
    plant = plant!(plant_species(:alder))
    plant.update!(properties: plant.properties.merge("training" => "espalier", "kept_height" => 2, "kept_width" => 4.5, "espalier_bearing" => 90))
    assert_equal({ height: 2.0, width: 4.5 }, plant.reload.plant_kept)
    assert_equal 90, plant.espalier_bearing

    plant.properties = plant.properties.merge("kept_width" => 50)
    assert_not plant.valid?, "wider than any kept tree"
    plant.reload.update!(properties: plant.properties.merge("espalier_bearing" => 200))
    assert_equal 20, plant.reload.espalier_bearing, "wires have no front: 200 is the same line as 20"

    plant.reload.update!(properties: plant.properties.merge("training" => "pollard"))
    assert_not plant.reload.properties.key?("espalier_bearing"), "a pollard has no wires"
    assert plant.properties.key?("kept_width")
    plant.update!(properties: plant.properties.merge("training" => "free"))
    assert_empty plant.reload.properties.keys & %w[training kept_height kept_width]
  end

  test "a support plant: its palette role says so, its sheet can override it, and it gives way after some years" do
    plant = plant!(plant_species(:alder))
    assert_not plant.support_plant?
    assert plant.support_plant?("support")
    assert plant.support_plant?("pioneer")
    assert_not plant.support_plant?("food")
    plant.update!(properties: plant.properties.merge("succession" => "productive", "support_until" => "8", "training" => "chop_and_drop"))
    plant.reload
    assert_not plant.support_plant?("support"), "the sheet wins over the palette"
    assert_equal 8, plant.support_until, "years are kept as a number"
    assert_equal "chop_and_drop", plant.plant_training
    plant.update!(properties: plant.properties.merge("succession" => "support"))
    assert plant.reload.support_plant?("food")
    plant.update!(properties: plant.properties.merge("succession" => "", "support_until" => ""))
    assert_not plant.reload.properties.key?("succession")
    assert_nil plant.support_until
    [ { "succession" => "nurse" }, { "support_until" => 0 }, { "support_until" => 61 }, { "support_until" => "soon" } ].each do |bad|
      plant.properties = plant.properties.merge(bad)
      assert_not plant.valid?, bad.inspect
      plant.reload
    end
  end

  test "a grafted fruit tree: its form, trunk, rootstock vigour and rootstock, all optional" do
    plant = plant!(plant_species(:apple))
    assert_nil plant.plant_graft
    plant.update!(properties: plant.properties.merge("graft_form" => "standard", "trunk_height" => "1,85", "rootstock_vigor" => "vigorous", "rootstock" => "  MM111 "))
    plant.reload
    assert_equal 1.85, plant.properties["trunk_height"], "a decimal comma is read, kept as a number"
    assert_equal({ form: "standard", trunkHeight: 1.85, vigor: "vigorous", rootstock: "MM111" }, plant.plant_graft)
    plant.update!(properties: plant.properties.merge("graft_form" => "", "trunk_height" => nil, "rootstock_vigor" => "", "rootstock" => " "))
    assert_nil plant.reload.plant_graft
    assert_empty plant.properties.slice(*PlantableFeature::GRAFT_KEYS)
    [ { "graft_form" => "espalier" }, { "rootstock_vigor" => "huge" }, { "trunk_height" => 5 }, { "trunk_height" => "tall" }, { "rootstock" => "x" * 41 } ].each do |bad|
      plant.properties = plant.properties.merge(bad)
      assert_not plant.valid?, bad.inspect
      plant.reload
    end
  end

  test "measures taken on the plant: decimal commas, girth in whole cm, the day defaults to today" do
    plant = plant!(plant_species(:apple))
    assert_nil plant.plant_measures
    plant.update!(properties: plant.properties.merge("measured_height" => "5,4", "crown_width" => "6", "trunk_girth" => "112.6"))
    plant.reload
    assert_equal 5.4, plant.properties["measured_height"]
    assert_equal 113, plant.properties["trunk_girth"]
    assert_equal Date.current.iso8601, plant.properties["measured_on"]
    assert_equal({ height: 5.4, crown: 6.0, girth: 113, on: Date.current.iso8601 }, plant.plant_measures)
    plant.update!(properties: plant.properties.merge("measured_height" => nil, "crown_width" => "", "trunk_girth" => nil))
    assert_nil plant.reload.plant_measures
    assert_not plant.properties.key?("measured_on"), "the day goes away with the last measure"
    [ { "measured_height" => 120 }, { "trunk_girth" => "huge" }, { "crown_width" => 0 }, { "measured_height" => 3, "measured_on" => (Date.current + 5).iso8601 } ].each do |bad|
      plant.properties = plant.properties.merge(bad)
      assert_not plant.valid?, bad.inspect
      plant.reload
    end
  end

  test "patch quantities: density × PostGIS area, count, strata default" do
    @patch.patch_items.create!(species: plant_species(:comfrey), density: 1)
    @patch.patch_items.create!(species: plant_species(:strawberry))
    @patch.patch_items.create!(species: plant_species(:apple), count: 2)

    quantities = @map.planted_quantities
    area = quantities.patch(@patch.id).area_m2
    assert_in_delta 316, area, 20
    assert_equal area.round, quantities.planned_for([ plant_species(:comfrey).id, nil ])
    assert_equal (6.0 * area).round, quantities.planned_for([ plant_species(:strawberry).id, nil ]), "ground cover default 6/m²"
    assert_equal 2, quantities.planned_for([ plant_species(:apple).id, nil ])
  end

  test "a plant placed inside a patch that composes it is a placement, not an extra plant" do
    @patch.patch_items.create!(species: plant_species(:apple), count: 3)
    plant!(plant_species(:apple), lng: 4.9041, lat: 50.3396)   # inside the patch
    plant!(plant_species(:apple), lng: 4.906, lat: 50.341, planted_on: "2026-02-01")  # isolated
    plant!(plant_species(:alder))
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.907, lat: 50.341), properties: {})  # no species

    quantities = @map.planted_quantities
    slot = quantities.slot_for([ plant_species(:apple).id, nil ])
    assert_equal 3, slot.composed
    assert_equal 1, slot.isolated
    assert_equal 2, slot.placed
    assert_equal 1, slot.planted
    assert_equal 4, slot.planned
    assert_equal 5, quantities.total
    assert_equal 1, quantities.unlinked_count
  end

  test "palette strata override drives the plant list" do
    @map.palette_items.create!(species: plant_species(:apple), strata: "canopy")
    plant!(plant_species(:apple))
    plant!(plant_species(:apple), variety: plant_varieties(:reinette))
    plant!(plant_species(:comfrey))

    list = @map.plant_list
    assert_equal 3, list.total
    assert_equal %w[canopy canopy herbaceous], list.rows.map(&:strata)
    assert_equal [ "Malus domestica", "Malus domestica 'Reinette grise'", "Symphytum officinale" ], list.rows.map(&:latin_name)
    assert_equal 2, list.species_count

    csv = list.to_csv
    assert csv.start_with?("﻿")
    lines = csv.delete_prefix("﻿").lines
    assert_equal "Strate;Nom latin;Variété;Nom commun;Plants isolés;Dans les patches;Total;Hauteur adulte (m);Envergure adulte (m)", lines.first.chomp
    assert_includes lines[2], "Malus domestica 'Reinette grise';Reinette grise;Pommier;1;0;1;4,50;4,00"
  end

  test "rejected and draft features are not counted" do
    plant!(plant_species(:apple)).update!(status: "draft")
    assert_equal 0, @map.planted_quantities.total
  end

  test "alerts: density, exposure, hardiness, invasive, nitrogen, pollination" do
    @patch.update!(properties: { "exposure" => "shade" })
    @patch.patch_items.create!(species: plant_species(:strawberry), density: 20)
    @patch.patch_items.create!(species: plant_species(:rosemary), count: 1)
    5.times { |i| plant!(plant_species(:apple), lng: 4.906 + i * 0.0001) }
    @map.palette_items.create!(species: plant_species(:robinia))

    alerts = @map.planting_alerts
    rules = alerts.alerts.map(&:rule)
    assert_includes rules, "density"
    assert_includes rules, "exposure"
    assert_includes rules, "hardiness"
    assert_includes rules, "invasive"
    assert_includes rules, "nitrogen"
    assert_not_includes rules, "pollination", "five seedlings of a self-sterile species pollinate each other"

    density = alerts.alerts.find { |a| a.rule == "density" }
    assert_equal @patch.id, density.feature_id
    assert_match "20 plants/m²", density.message
    hardiness = alerts.alerts.find { |a| a.rule == "hardiness" }
    assert_match "zone 8", hardiness.message
    assert_match "zone 7", hardiness.message
    nitrogen = alerts.alerts.find { |a| a.rule == "nitrogen" }
    assert_equal "warning", nitrogen.level
    assert_equal alerts.alerts.select { |a| a.feature_id == @patch.id }, alerts.for_feature(@patch.id)
    assert_equal 7, alerts.as_json[:zone]
  end

  test "pollination: a single self-sterile cultivar is flagged, two cultivars are partners" do
    plant!(plant_species(:apple), variety: plant_varieties(:reinette))
    plant!(plant_species(:apple), variety: plant_varieties(:reinette), lng: 4.9062)
    assert_includes @map.planting_alerts.alerts.map(&:rule), "pollination"
    plant!(plant_species(:apple), variety: plant_varieties(:boskoop), lng: 4.9064)
    assert_not_includes @map.planting_alerts.alerts.map(&:rule), "pollination"
  end

  test "nitrogen: enough fixers, no alert; strata alert lists missing strata" do
    4.times { |i| plant!(plant_species(:apple), lng: 4.906 + i * 0.0001) }
    plant!(plant_species(:alder), lng: 4.907)
    10.times { |i| plant!(plant_species(:comfrey), lng: 4.908 + i * 0.0001) }
    alerts = @map.planting_alerts.alerts
    assert_not_includes alerts.map(&:rule), "nitrogen"
    strata = alerts.find { |a| a.rule == "strata" }
    assert_match "arbustive", strata.message
    assert_match "couvre-sol", strata.message
  end

  test "alerts: what the catalogue does not say is said, not taken for a fit" do
    plant_species(:comfrey).update!(hardiness_zone: nil, exposures: [])
    @patch.update!(properties: { "exposure" => "shade" })
    @patch.patch_items.create!(species: plant_species(:comfrey), density: 1)

    unknown = @map.planting_alerts.alerts.select { |a| a.rule == "unknown" }
    assert_equal %w[info info], unknown.map(&:level)
    assert_match "jusqu'à quel froid tient", unknown.first.message
    assert_match "quelle exposition préfère", unknown.last.message
    assert unknown.all? { |a| a.message.include?(plant_species(:comfrey).common_name || "Symphytum officinale") }
  end

  test "palette suggestions fill what is missing, hardy and not invasive" do
    @map.palette_items.create!(species: plant_species(:apple))
    suggestions = PaletteSuggestions.new(@map).suggestions
    reasons = suggestions.to_h { |s| [ s.species.latin_name, s.reason ] }
    assert_equal "nitrogen", reasons["Alnus glutinosa"]
    assert_not reasons.key?("Robinia pseudoacacia")
    assert_not reasons.key?("Salvia rosmarinus")
    assert_not reasons.key?("Malus domestica"), "already in the palette"
  end

  test "palette items: one per species or cultivar, variety of its species" do
    @map.palette_items.create!(species: plant_species(:apple))
    assert_not @map.palette_items.new(species: plant_species(:apple)).valid?
    assert @map.palette_items.new(species: plant_species(:apple), variety: plant_varieties(:reinette)).valid?
    assert_not @map.palette_items.new(species: plant_species(:alder), variety: plant_varieties(:reinette)).valid?
    assert_not @map.palette_items.new(species: plant_species(:alder), role: "boss").valid?
  end

  test "observations: stats per species from the latest observation of each plant" do
    plant = plant!(plant_species(:apple), planted_on: "2026-03-01")
    other = plant!(plant_species(:apple), planted_on: "2026-03-01", lng: 4.9062)
    plant.plant_observations.create!(observed_on: "2026-04-01", survival: "struggling", vigor: 2)
    plant.plant_observations.create!(observed_on: "2026-06-01", survival: "established", vigor: 4)
    other.plant_observations.create!(observed_on: "2026-06-01", survival: "dead")

    stats = PlantObservation.stats_for(plant_species(:apple))
    assert_equal 2, stats[:plants]
    assert_equal 2, stats[:observed]
    assert_equal 1, stats[:gardens]
    assert_equal 1, stats[:established]
    assert_equal 1, stats[:dead]
    assert_equal 50, stats[:survivalRate]
    assert_equal 4.0, stats[:averageVigor]
    assert_nil PlantObservation.stats_for(plant_species(:alder))

    assert_not plant.plant_observations.new(observed_on: Date.current + 2, survival: "dead").valid?
    assert plant.plant_observations.new(observed_on: Date.current + 1, survival: "dead").valid?, "a day ahead for time zones"
    assert_not @patch.plant_observations.new(observed_on: Date.current, survival: "dead").valid?
  end

  test "observations: a planted plant counts before any observation, a planned one does not" do
    plant!(plant_species(:alder))
    assert_nil PlantObservation.stats_for(plant_species(:alder)), "a plant not in the ground yet"

    plant!(plant_species(:alder), planted_on: "2026-09-30")
    stats = PlantObservation.stats_for(plant_species(:alder))
    assert_equal 1, stats[:plants]
    assert_equal 1, stats[:gardens]
    assert_equal 0, stats[:observed]
    assert_nil stats[:survivalRate]
    assert_nil stats[:averageVigor]

    observed = plant!(plant_species(:alder), lng: 4.9062)
    observed.plant_observations.create!(observed_on: "2026-10-01", survival: "established")
    stats = PlantObservation.stats_for(plant_species(:alder))
    assert_equal 2, stats[:plants], "an observed plant is in the ground, planting date or not"
    assert_equal 1, stats[:observed]
    assert_equal 100, stats[:survivalRate]

    plant!(plant_species(:alder), planted_on: "2026-09-30", lng: 4.9064).update!(status: "draft")
    @map.update!(archived_at: Time.current)
    assert_nil PlantObservation.stats_for(plant_species(:alder)), "archived maps are left out"
  end

  test "in-ground counts per species, for the catalogue cards" do
    plant!(plant_species(:apple), planted_on: "2026-03-01")
    plant!(plant_species(:apple), lng: 4.9062)
    observed = plant!(plant_species(:alder), lng: 4.9064)
    observed.plant_observations.create!(observed_on: "2026-10-01", survival: "established")
    plant!(plant_species(:alder), planted_on: "2026-09-30", lng: 4.9066).update!(status: "draft")

    counts = PlantObservation.in_ground_counts([ plant_species(:apple).id, plant_species(:alder).id, plant_species(:strawberry).id ])
    assert_equal({ plant_species(:apple).id => 1, plant_species(:alder).id => 1 }, counts)
    assert_equal({}, PlantObservation.in_ground_counts([]))
  end

  test "species plantings: only the maps the person can open, in the ground or planned" do
    plant!(plant_species(:apple), variety: plant_varieties(:reinette), planted_on: "2026-03-01")
    plant!(plant_species(:apple), lng: 4.9062)
    plant!(plant_species(:alder), lng: 4.9064, planted_on: "2026-03-01")

    mine = SpeciesPlantings.new(plant_species(:apple), users(:michael)).as_json
    assert_equal 1, mine[:inGround]
    assert_equal 1, mine[:planned]
    assert_equal [ { id: @map.id, name: @map.name, inGround: 1, planned: 1 } ], mine[:maps]
    planted = mine[:points].find { |p| p[:inGround] }
    assert_equal "2026-03-01", planted[:plantedOn]
    assert_equal plant_varieties(:reinette).name, planted[:variety]
    assert_in_delta 4.906, planted[:lng], 1e-6
    assert_in_delta 50.341, planted[:lat], 1e-6

    assert_equal 2, SpeciesPlantings.new(plant_species(:apple), users(:alice)).as_json[:points].size, "a viewer sees the map"
    stranger = SpeciesPlantings.new(plant_species(:apple), users(:bob)).as_json
    assert_empty stranger[:points], "never another person's private map"
    assert_empty stranger[:maps]

    @map.update!(archived_at: Time.current)
    assert_empty SpeciesPlantings.new(plant_species(:apple), users(:michael)).as_json[:points]
  end

  test "map hardiness comes from its region" do
    assert_equal 7, @map.hardiness_zone
    assert_equal(-17.6, @map.min_temperature_c)
    assert_equal "BE", @map.country_code
  end

  test "the plant list narrowed to a tag, or to the untagged plants" do
    @patch.update!(tags: [ "Phase 1" ])
    @patch.patch_items.create!(species: plant_species(:apple), count: 2)
    # A placement of the patch's apple line: counted once, with the patch.
    plant!(plant_species(:apple), lng: 4.9041, lat: 50.3396).update!(tags: [ "phase 1" ])
    plant!(plant_species(:alder)).update!(tags: [ "Haie" ])
    plant!(plant_species(:comfrey))

    phase = @map.plant_list(tag: "PHASE 1")
    assert_equal [ [ plant_species(:apple).id, 2 ] ], phase.rows.map { |r| [ r.species_id, r.total ] }
    assert_equal [ plant_species(:alder).id ], @map.plant_list(tag: "haie").rows.map(&:species_id)
    assert_equal [ plant_species(:comfrey).id ], @map.plant_list(tag: :untagged).rows.map(&:species_id)
    assert_equal 4, @map.plant_list.total
  end
end

require "test_helper"

class Relief::GrowingPlantsTest < ActiveSupport::TestCase
  setup do
    @map = Map.create!(name: "Verger", owner: users(:michael), region: regions(:wallonia))
    @map.update!(boundary: square(lng: 4.9, lat: 50.34, size: 0.001))
  end

  test "each plant point with its adult size, its maturity and when it was planted" do
    planted = @map.features.create!(layer: "plants", kind: "plant", name: "Le grand", geometry: point(lng: 4.9002, lat: 50.3401),
                                    properties: { "species_id" => plant_species(:apple).id, "planted_on" => "2025-11-20", "number" => 4 })
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9003, lat: 50.3402),
                          properties: { "species_id" => plant_species(:alder).id })
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9004, lat: 50.3402),
                          properties: { "species_id" => plant_species(:alder).id }, status: "draft")

    data = Relief::GrowingPlants.new(@map).as_json
    assert_equal "2025-11-20", data[:origin]
    assert_equal Date.current.iso8601, data[:today]
    assert_equal 2, data[:plants].size, "drafts are not part of the design yet"

    apple = data[:plants].first
    assert_equal planted.id, apple[:id]
    assert_in_delta 4.9002, apple[:lng], 1e-6
    assert_equal "sub_canopy", apple[:strata]
    assert_equal 4.5, apple[:heightM]
    assert_equal 4.0, apple[:spreadM]
    assert_equal PlantGrowth.maturity(strata: "sub_canopy", species: plant_species(:apple)).years, apple[:maturityYears]
    assert_equal "2025-11-20", apple[:plantedOn]
    assert_equal "Le grand", apple[:ownName]
    assert_nil apple[:training]
    assert_kind_of Array, apple[:flowering], "its months in flower and fruit dress it for the season"
    assert_kind_of Array, apple[:fruiting]

    alder = data[:plants].last
    assert_equal "canopy", alder[:strata]
    assert_equal 20.0, alder[:heightM]
    assert_nil alder[:plantedOn]
  end

  test "the editor's 3D also gets the AI's drafts, as such, with their reason" do
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9002, lat: 50.3401),
                          properties: { "species_id" => plant_species(:apple).id })
    draft = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9004, lat: 50.3402), status: "draft", source: "ai",
                                  rationale: "Au sud de la haie, à l'abri de la bise.", properties: { "species_id" => plant_species(:alder).id })
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9005, lat: 50.3402), status: "rejected",
                          properties: { "species_id" => plant_species(:alder).id })

    plants = Relief::GrowingPlants.new(@map, drafts: true).as_json[:plants]
    assert_equal 2, plants.size, "a refused proposal stays out"
    assert_nil plants.first[:draft]
    assert_equal draft.id, plants.last[:id]
    assert plants.last[:draft]
    assert_equal "Au sud de la haie, à l'abri de la bise.", plants.last[:rationale]
  end

  test "each plant carries what it needs, to say in 3D whether a spot suits it" do
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9002, lat: 50.3401),
                          properties: { "species_id" => plant_species(:apple).id })
    apple = Relief::GrowingPlants.new(@map).as_json[:plants].sole
    assert_equal plant_species(:apple).exposures, apple[:exposures]
    assert_equal plant_species(:apple).soil_moisture, apple[:soilMoisture]
    # The winters its sheet says it stands, nil when it does not say.
    assert_equal 5, apple[:hardinessZone]
  end

  test "a plant in the ground since an unknown date is shown grown, and moves no year 0" do
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9002, lat: 50.3401),
                          properties: { "species_id" => plant_species(:apple).id, "planted_on" => "2020-05-01", "planted_on_precision" => "unknown" })
    data = Relief::GrowingPlants.new(@map).as_json
    assert_equal Date.current.iso8601, data[:origin]
    assert_nil data[:plants].first[:plantedOn]
    assert data[:plants].first[:plantedLongAgo]
  end

  test "a pollard says so: the browser draws it smaller" do
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9002, lat: 50.3401),
                          properties: { "species_id" => plant_species(:alder).id, "training" => "pollard" })
    assert_equal "pollard", Relief::GrowingPlants.new(@map).as_json[:plants].sole[:training]
  end

  test "a support plant says so, from its palette role or its sheet, and when it gives way" do
    @map.palette_items.create!(species: plant_species(:alder), role: "support")
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9002, lat: 50.3401),
                          properties: { "species_id" => plant_species(:alder).id, "support_until" => 10 })
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9003, lat: 50.3401),
                          properties: { "species_id" => plant_species(:alder).id, "succession" => "productive" })
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9004, lat: 50.3401),
                          properties: { "species_id" => plant_species(:apple).id })
    plants = Relief::GrowingPlants.new(@map).as_json[:plants]
    assert_equal [ true, false, false ], plants.map { |p| p[:support] }
    assert_equal [ 10, nil, nil ], plants.map { |p| p[:supportUntil] }
  end

  test "a grafted tree says its form and rootstock: the browser plants it on its trunk" do
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9002, lat: 50.3401),
                          properties: { "species_id" => plant_species(:alder).id, "graft_form" => "half_standard", "rootstock" => "MM106" })
    graft = Relief::GrowingPlants.new(@map).as_json[:plants].sole[:graft]
    assert_equal({ form: "half_standard", trunkHeight: nil, vigor: nil, rootstock: "MM106" }, graft)
  end

  test "a measured tree says its measures, and every plant its silhouette" do
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9002, lat: 50.3401),
                          properties: { "species_id" => plant_species(:alder).id, "planted_on" => "2026-10-18", "planted_on_precision" => "unknown",
                                        "measured_height" => 18, "crown_width" => 17, "trunk_girth" => 470, "measured_on" => "2026-11-20" })
    plant = Relief::GrowingPlants.new(@map).as_json[:plants].sole
    assert_equal({ height: 18.0, crown: 17.0, girth: 470, on: "2026-11-20" }, plant[:measures])
    assert_equal PlantCrownForm.for(plant_species(:alder))&.dig(:form), plant[:crownForm]
    # Its look for the 3D: the species' values, else its genus'.
    assert_equal PlantLook.values(plant_species(:alder)), plant[:look]
    assert_equal "dark_green", plant[:look][:foliageTone]
  end

  test "a tree the catalogue does not know still looks like itself" do
    tree = ->(name, properties = {}) { @map.features.create!(layer: "existing", kind: "existing_tree", name:, geometry: point(lng: 4.9002, lat: 50.3401), properties:) }
    tree.("Pin d'Autriche", { "species" => "Pinus nigra", "height_m" => 15 })
    tree.("Pin")
    tree.("Mélèze")
    tree.("Arbre à préciser")
    tree.("Vieil arbre", { "species_id" => plant_species(:alder).id })

    austrian, pine, larch, unknown, linked = Relief::GrowingPlants.new(@map).as_json[:plants]
    assert_equal [ "pinus", "evergreen", "round" ], austrian.values_at(:genus, :foliage, :crownForm)
    assert_equal "Pinus nigra", austrian[:latinName]
    assert_equal "dark", austrian[:look][:barkColor]
    assert_equal [ "pinus", "evergreen", nil ], pine.values_at(:genus, :foliage, :latinName), "a guess is not shown as a fact"
    assert_equal "deciduous", larch[:foliage]
    assert_nil unknown[:foliage]
    assert_nil unknown[:genus]
    assert_equal plant_species(:alder).id, linked[:speciesId], "the species it is linked to"
  end

  test "the trees already on the land grow in 3D at the size noted on them" do
    lime = @map.features.create!(layer: "existing", kind: "existing_tree", name: "Grand tilleul", geometry: point(lng: 4.9002, lat: 50.3401),
                                 properties: { "species" => "alnus glutinosa", "height_m" => 18, "crown_diameter_m" => 18, "keep" => true, "number" => 7 })
    oak = @map.features.create!(layer: "existing", kind: "existing_tree", name: "Chêne", geometry: point(lng: 4.9003, lat: 50.3402),
                                properties: { "crown_diameter_m" => 16 })
    @map.features.create!(layer: "existing", kind: "existing_tree", geometry: point(lng: 4.9004, lat: 50.3402), properties: { "health" => "dead" })
    @map.features.create!(layer: "existing", kind: "existing_tree", geometry: point(lng: 4.9005, lat: 50.3402), properties: { "removed_on" => "2026-01-01" })

    data = Relief::GrowingPlants.new(@map).as_json
    assert_equal [ lime.id, oak.id ], data[:plants].map { |p| p[:id] }, "dead or removed trees are not drawn"
    assert_equal Date.current.iso8601, data[:origin], "an old tree moves no year 0"

    first = data[:plants].first
    assert first[:existing]
    assert first[:plantedLongAgo]
    assert_equal plant_species(:alder).id, first[:speciesId], "the species typed on the tree, without case"
    assert_equal({ height: 18.0, crown: 18.0, girth: nil, on: nil }, first[:measures])
    assert_equal "Grand tilleul", first[:ownName]
    assert_equal 7, first[:number], "its number on the plan, in its pastille"

    unknown = data[:plants].last
    assert_nil unknown[:speciesId]
    assert_equal "canopy", unknown[:strata], "a 16 m crown is a tall tree"
    assert_equal({ height: nil, crown: 16.0, girth: nil, on: nil }, unknown[:measures])
  end

  test "nothing planted yet: year 0 is today" do
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9002, lat: 50.3401),
                          properties: { "species_id" => plant_species(:comfrey).id })
    data = Relief::GrowingPlants.new(@map).as_json
    assert_equal Date.current.iso8601, data[:origin]
    assert_equal "herbaceous", data[:plants].first[:strata]
  end

  test "a plant without species grows as a shrub of default size, flagged as indicative" do
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9002, lat: 50.3401), properties: {})
    plant = Relief::GrowingPlants.new(@map).as_json[:plants].first
    assert_equal "shrub", plant[:strata]
    assert_equal PlantGrowth::HEIGHT_BY_STRATA["shrub"], plant[:heightM]
    assert plant[:indicative]
  end

  test "patches with their outline and lines, capped for the 3D" do
    patch = @map.features.create!(layer: "plants", kind: "patch", name: "Massif", geometry: square(lng: 4.9002, lat: 50.3401, size: 0.0001))
    patch.patch_items.create!(species: plant_species(:comfrey), count: 900)
    patch.patch_items.create!(species: plant_species(:strawberry), count: 300)

    data = Relief::GrowingPlants.new(@map).as_json
    row = data[:patches].sole
    assert_equal "Massif", row[:name]
    assert_equal 5, row[:ring].size
    assert_equal [ 900, 300 ], row[:lines].map { |l| l[:quantity] }
    assert_equal Relief::GrowingPlants::PATCH_LIMIT, row[:lines].sum { |l| l[:shown] }
  end

  test "hedges grow too: each line with its growth, its planting and the palette's hedge species to wear" do
    @map.palette_items.create!(species: plant_species(:alder), role: "hedge")
    planned = @map.features.create!(layer: "structures", kind: "windbreak", name: "Brise-vent nord",
      geometry: { "type" => "LineString", "coordinates" => [ [ 4.9001, 50.3404 ], [ 4.9006, 50.3404 ] ] }, properties: { "planned" => true })
    done = @map.features.create!(layer: "structures", kind: "hedge",
      geometry: { "type" => "LineString", "coordinates" => [ [ 4.9001, 50.3401 ], [ 4.9006, 50.3401 ] ] }, properties: { "built_on" => "2024-11-15" })
    old = @map.features.create!(layer: "existing", kind: "existing_hedge",
      geometry: { "type" => "LineString", "coordinates" => [ [ 4.9001, 50.3402 ], [ 4.9006, 50.3402 ] ] }, properties: { "height_m" => 2 })

    hedges = Relief::GrowingPlants.new(@map).as_json[:hedges].index_by { _1[:id] }
    assert_equal [ planned.id, done.id, old.id ].sort, hedges.keys.sort
    assert_equal "Brise-vent nord", hedges[planned.id][:label]
    assert_equal 10.0, hedges[planned.id][:growth][:heightM]
    assert hedges[planned.id][:planned]
    assert_equal [ plant_species(:alder).id ], hedges[planned.id][:looks].map { _1[:speciesId] }
    assert_equal "2024-11-15", hedges[done.id][:plantedOn]
    assert hedges[old.id][:plantedLongAgo]
    assert_empty hedges[old.id][:looks], "a hedge already there keeps its own plants"

    in_five = Relief::GrowingPlants.hedge_size_at(hedges[planned.id], target: Date.current.next_year(5))
    in_thirty = Relief::GrowingPlants.hedge_size_at(hedges[planned.id], target: Date.current.next_year(30))
    assert_operator in_five[:height], :<, in_thirty[:height]
    assert_nil Relief::GrowingPlants.hedge_size_at(hedges[planned.id], target: Date.current.prev_year)
    assert_equal 2.0, Relief::GrowingPlants.hedge_size_at(hedges[old.id], target: Date.current)[:height].round(2)
  end

  test "every variant's plants at once, a common one only once" do
    one, two, empty = %w[Un Deux Trois].map { @map.variants.create!(name: _1) }
    plant = lambda do |lng, variant, planted_on = nil|
      @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng:, lat: 50.3401), variant:,
                            properties: { "species_id" => plant_species(:apple).id, "planned" => true, "planted_on" => planted_on }.compact)
    end
    common, mine, theirs = plant.(4.9001, nil), plant.(4.9002, one), plant.(4.9003, two)

    data = Relief::GrowingPlants.across(@map, [ one, two, empty ])
    assert_equal [ common, mine, theirs ].map(&:id).sort, data[:plants].pluck(:id).sort
    assert_equal Date.current.iso8601, data[:origin]
    assert_equal [ common, mine ].map(&:id).sort, Relief::GrowingPlants.new(@map).as_json[:plants].pluck(:id).sort, "alone, the retained variant"
  end

  test "a map without variants grows its whole project" do
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9001, lat: 50.3401), properties: { "species_id" => plant_species(:apple).id })
    assert_equal 1, Relief::GrowingPlants.across(@map, [])[:plants].size
  end
end

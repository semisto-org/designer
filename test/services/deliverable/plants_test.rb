require "test_helper"
require_relative "../../test_helpers/collab_test_helper"

class Deliverable::PlantsTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    @owner = users(:michael)
    @map.features.where(layer: %w[plants existing]).delete_all
    @kept = @map.variants.create!(name: "Verger productif")
    @forest = @map.variants.create!(name: "Jardin-forêt")
  end

  def plant(species, lng:, number:, variant: nil, **properties)
    @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng:), variant:, created_by: @owner, updated_by: @owner,
                          properties: { "species_id" => plant_species(species).id, "number" => number }.merge(properties.stringify_keys))
  end

  def publish(variant_ids:, **options)
    MapPublication.publish!(@map, by: @owner, kind: "deliverable",
      options: { "feature_layers" => MapFeature::LAYERS - %w[networks], "show_planned" => true, "variant_ids" => variant_ids }.merge(options.stringify_keys))
  end

  test "groups the plan's plants: what is already there, then each variant's whole palette" do
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Le vieil aulne", geometry: point(lng: 4.9001),
                          properties: { "species" => "Alnus glutinosa", "number" => 7, "height_m" => 14 }, created_by: @owner, updated_by: @owner)
    plant(:apple, lng: 4.9002, number: 3, variety_id: plant_varieties(:reinette).id, planted_on: "2024-05-01")
    plant(:apple, lng: 4.9003, number: 12, variant: @kept)
    plant(:alder, lng: 4.9004, number: 20, variant: @forest)
    plant(:comfrey, lng: 4.9005, number: 30)

    data = Deliverable::Plants.new(publish(variant_ids: [ @forest.id, @kept.id ])).as_json
    groups = data[:groups].index_by { _1[:key] }
    assert_equal [ "existing", "variant-#{@forest.id}", "variant-#{@kept.id}" ], data[:groups].map { _1[:key] }
    assert_equal "Jardin-forêt", groups["variant-#{@forest.id}"][:name]

    existing = groups["existing"][:rows]
    assert_equal [ [ "7" ], [ "3" ] ], existing.map { _1[:numbers] }, "the tree already there and the apple already planted, tallest first"
    assert_equal plant_varieties(:reinette).id, existing.last[:varietyId]
    assert_equal [ 8, 9, 10 ], existing.last[:harvestMonths], "the species' harvest, the variety having no picking month"

    forest = groups["variant-#{@forest.id}"][:rows].map { _1[:numbers] }
    assert_equal [ [ "20" ], [ "30" ] ], forest, "its own alder and the common comfrey"
    assert_equal [ [ "12" ], [ "30" ] ], groups["variant-#{@kept.id}"][:rows].map { _1[:numbers] }

    assert_equal "Malus domestica", data[:species][plant_species(:apple).id.to_s][:latinName]
    assert_equal "Reinette grise", data[:varieties][plant_varieties(:reinette).id.to_s][:name]
  end

  test "one variant shown: one « Projet » group; no plants: nothing" do
    assert_nil Deliverable::Plants.new(publish(variant_ids: [])).as_json

    plant(:apple, lng: 4.9003, number: 12)
    data = Deliverable::Plants.new(publish(variant_ids: [])).as_json
    assert_equal [ "project" ], data[:groups].map { _1[:key] }
    assert_equal 1, data[:groups].first[:rows].first[:count]
  end

  test "species of the plants to come hidden: anonymous circles on the plan, only what is already there in the palette" do
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Le vieil aulne", geometry: point(lng: 4.9001),
                          properties: { "species" => "Alnus glutinosa", "number" => 7, "height_m" => 14 }, created_by: @owner, updated_by: @owner)
    planted = plant(:apple, lng: 4.9002, number: 3, planted_on: "2024-05-01")
    to_come = plant(:apple, lng: 4.9003, number: 12, variety_id: plant_varieties(:reinette).id)
    to_come.update!(name: "Le pommier de Lise")

    publication = publish(variant_ids: [], hide_planned_species: true)
    assert publication.options["hide_planned_species"]
    snapshot = publication.snapshot
    assert snapshot["planned_species_hidden"]

    plants = snapshot.dig("growth", "plants").index_by { _1["id"] }
    hidden = plants[to_come.id]
    assert_equal plants[planted.id]["strata"], hidden["strata"], "same strata, so same colour, as the apple planted"
    %w[speciesId varietyId name latinName number].each { |key| assert_nil hidden[key], key }
    assert_empty hidden["fruiting"]
    assert hidden["heightM"].to_f.positive?, "it still grows on the years bar"
    assert_equal "3", plants[planted.id]["number"].to_s, "a plant in the ground keeps its number"
    assert_nil snapshot["features"].find { _1["id"] == to_come.id }.dig("properties", "name"), "nor its own name"
    refute_includes snapshot.to_json, "Reinette"

    data = Deliverable::Plants.new(publication).as_json
    assert_equal [ "existing" ], data[:groups].map { _1[:key] }, "nothing of the project in the palette or the calendar"
    assert data[:speciesToCome]
    assert_not_includes data[:varieties].keys, plant_varieties(:reinette).id.to_s

    shown = publish(variant_ids: [], hide_planned_species: false)
    assert_nil shown.snapshot["planned_species_hidden"]
    assert_equal [ "existing", "project" ], Deliverable::Plants.new(shown).as_json[:groups].map { _1[:key] }
  end

  test "a line names the plants the team named otherwise on the plan: their variety, without the number" do
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "5 Pommier Reinette de Lautenne", geometry: point(lng: 4.9001),
                          properties: { "species" => "Malus domestica", "number" => 5 }, created_by: @owner, updated_by: @owner)
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Pommier", geometry: point(lng: 4.9002),
                          properties: { "species" => "Malus domestica", "number" => 6 }, created_by: @owner, updated_by: @owner)

    row = Deliverable::Plants.new(publish(variant_ids: [])).as_json[:groups].first[:rows].first
    assert_equal [ "5", "6" ], row[:numbers]
    assert_equal [ { number: "5", name: "Pommier Reinette de Lautenne" } ], row[:ownNames], "the one only named by its species is left out"
  end
end

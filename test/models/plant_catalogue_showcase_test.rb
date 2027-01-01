require "test_helper"

class PlantCatalogueShowcaseTest < ActiveSupport::TestCase
  test "reads the species name in a Notion page path" do
    assert_equal "Malus domestica", PlantCatalogueShowcase.name_from_notion_path("/Malus-domestica-0123456789abcdef0123456789abcdef")
    assert_equal "Pommier", PlantCatalogueShowcase.name_from_notion_path("/semisto-db/Pommier-0123456789abcdef0123456789abcdef?pvs=4")
    assert_equal "Aulne glutineux", PlantCatalogueShowcase.name_from_notion_path("/Aulne-glutineux")
    assert_equal "", PlantCatalogueShowcase.name_from_notion_path("/0123456789abcdef0123456789abcdef")
    assert_equal "", PlantCatalogueShowcase.name_from_notion_path("/")
    assert_equal "", PlantCatalogueShowcase.name_from_notion_path(nil)
  end

  test "counts the reviewed catalogue, per strata" do
    data = PlantCatalogueShowcase.new.as_json
    assert_equal PlantSpecies.reviewed.count, data[:speciesCount]
    assert_equal PlantSpecies.reviewed.where(strata: "canopy").count, data[:strata]["canopy"]
    assert_equal 0, data[:strata].fetch("aquatic", 0) if PlantSpecies.reviewed.where(strata: "aquatic").none?
    assert_nil data[:arrival]
  end

  test "lists what is harvested and what flowers this month, the most edible first" do
    september = PlantCatalogueShowcase.new(today: Date.new(2026, 9, 15)).catalogue[:month]
    assert_equal 9, september[:number]
    assert_includes september[:harvest][:names], "Pommier"
    edible = PlantSpecies.reviewed.where("9 = ANY(harvest_months)").select(&:edible?)
    assert_equal edible.size, september[:harvest][:count]
    plant_species(:alder).update!(harvest_months: [ 9 ])
    assert_equal edible.size, PlantCatalogueShowcase.new(today: Date.new(2026, 9, 15)).catalogue[:month][:harvest][:count], "nothing to pick on an alder"
    april = PlantCatalogueShowcase.new(today: Date.new(2026, 4, 15)).catalogue[:month]
    assert_includes april[:flowering][:names], "Pommier"
  end

  test "finds the plant an old page was about, or keeps the query to search it" do
    found = PlantCatalogueShowcase.new(from: "/Pommier-0123456789abcdef0123456789abcdef").arrival
    assert_equal "Malus domestica", found.dig(:species, :latinName)

    missing = PlantCatalogueShowcase.new(from: "/Baobab-0123456789abcdef0123456789abcdef").arrival
    assert_equal "Baobab", missing[:query]
    assert_nil missing[:species]
  end

  test "never shows a species still waiting for review" do
    plant_species(:apple).update_columns(review_status: "proposed")
    assert_nil PlantCatalogueShowcase.new(from: "/Malus-domestica").arrival[:species]
  end
end

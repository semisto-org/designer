require "test_helper"

# A tree at the neighbour's: outside the boundary on its own, or marked on its sheet.
class MapFeatureNeighbourTest < ActiveSupport::TestCase
  setup { @map = maps(:ahinvaux) }

  def tree!(lng:, lat: 50.341, kind: "existing_tree", **properties)
    layer = kind == "plant" ? "plants" : "existing"
    @map.features.create!(layer:, kind:, geometry: point(lng:, lat:), properties: properties.transform_keys(&:to_s))
  end

  test "outside the boundary by more than a metre, a tree is the neighbour's; on the line, it is ours" do
    assert tree!(lng: 4.9).neighbour?
    assert_not tree!(lng: 4.906).neighbour?
    # Half a metre over the western edge (4.903): GPS and hands are not exact.
    assert_not tree!(lng: 4.903 - 0.000007).neighbour?
    assert_not @map.features.create!(layer: "animals", kind: "beehive", geometry: point(lng: 4.9, lat: 50.341)).neighbour?
  end

  test "the sheet has the last word, both ways, and the scopes agree" do
    hedge = tree!(lng: 4.906, kind: "plant", neighbour: "true")
    over = tree!(lng: 4.9, kind: "plant", neighbour: false)
    beech = tree!(lng: 4.9)
    assert_equal true, hedge.properties["neighbour"]
    assert hedge.neighbour?
    assert_not over.neighbour?
    assert_equal [ beech.id, hedge.id ].sort, @map.features.at_the_neighbours.pluck(:id).sort
    assert_includes @map.features.of_the_project.pluck(:id), over.id
    assert_equal Set[beech.id, hedge.id], MapFeature.neighbour_ids([ hedge, over, beech ])
    assert_nil tree!(lng: 4.906, neighbour: "maybe").properties["neighbour"]
  end

  test "an existing tree names its catalogue species, or none" do
    oak = tree!(lng: 4.906, species: "Chêne", species_id: plant_species(:apple).id.to_s)
    assert_equal plant_species(:apple).id, oak.tree_species_id
    assert_nil tree!(lng: 4.906, species_id: "chêne").properties["species_id"]
    stray = @map.features.build(layer: "existing", kind: "existing_tree", geometry: point(lng: 4.906, lat: 50.341), properties: { "species_id" => 999_999 })
    assert_not stray.valid?
  end
end

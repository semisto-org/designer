require "test_helper"

class Maps::PlantLabelsControllerTest < ActionDispatch::IntegrationTest
  # Plants of the project stand inside the map's boundary; outside it they are the neighbour's.
  def point(lng: 4.906, lat: 50.341) = super

  setup do
    @map = maps(:ahinvaux)
    @apple = plant_species(:apple)
    @apple.update!(edible_parts: %w[fruit], edible_rating: 5, flowering_months: [ 4, 5 ], harvest_months: [ 9, 10 ], height_min_m: 4, height_max_m: 8)
    @first = @map.features.create!(layer: "plants", kind: "plant", geometry: point, properties: { "species_id" => @apple.id, "number" => 2, "training" => "pollard", "planted_on" => "2024-03-12" })
    @second = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9061), properties: { "species_id" => @apple.id, "number" => 1 })
  end

  test "a reader prints every plant's label, in the order of their numbers, with a QR code to its sheet" do
    sign_in_as users(:alice)
    get map_plant_labels_path(@map), headers: inertia_headers
    assert_response :success
    assert_equal "maps/plant_labels/show", response.parsed_body["component"]
    labels = response.parsed_body.dig("props", "labels")
    assert_equal [ 1, 2 ], labels.map { _1["number"] }
    pollard = labels.last
    assert_equal "http://www.example.com/maps/#{@map.id}?feature=#{@first.id}", pollard["url"]
    assert_equal({ "strata" => @apple.default_strata, "heightMin" => 4.0, "heightMax" => 8.0 }, pollard["nature"])
    # A pollard stays low between two cuts, whatever its species reaches.
    assert_equal PlantGrowth::Curve::MANAGED_SIZE["pollard"].first, pollard.dig("project", "heightMax")
    assert_equal "pollard", pollard["training"]
    assert_equal [ 4, 5 ], pollard.dig("months", "flowering")
    assert_equal [ "fruit" ], pollard["edibleParts"]
    assert_equal "2024-03-12", pollard["plantedOn"]
    # Left free in its own strata, the label repeats nothing.
    assert_nil labels.first.dig("project", "heightMax")
  end

  test "only the plants ticked in the palette" do
    sign_in_as users(:michael)
    get map_plant_labels_path(@map, ids: "#{@first.id},abc"), as: :json
    assert_equal [ @first.id ], response.parsed_body["labels"].map { _1["id"] }
  end

  test "a neighbour's tree or another map's plant never gets a label" do
    neighbour = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.95, lat: 50.36), properties: { "species_id" => @apple.id })
    sign_in_as users(:michael)
    get map_plant_labels_path(@map, ids: [ @second.id, neighbour.id ].join(",")), as: :json
    assert_equal [ @second.id ], response.parsed_body["labels"].map { _1["id"] }
  end

  test "someone without a role on the map gets nothing" do
    sign_in_as users(:bob)
    get map_plant_labels_path(@map), as: :json
    assert_response :not_found
  end
end

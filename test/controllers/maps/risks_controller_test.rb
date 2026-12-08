require "test_helper"

class Maps::RisksControllerTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
    @map.features.create!(layer: "networks", kind: "electric_line", properties: { "buried" => false, "height_m" => 4 },
                          geometry: { "type" => "LineString", "coordinates" => [ [ 4.905, 50.341 ], [ 4.907, 50.341 ] ] })
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Frêne", properties: { "height_m" => 12 },
                          geometry: { "type" => "Point", "coordinates" => [ 4.906, 50.34101 ] })
  end

  test "the panel's risks; the overhead lines for editors who show the networks" do
    sign_in_as users(:michael)
    get map_risks_path(@map), as: :json
    assert_response :success
    assert_not response.parsed_body["items"].any? { _1["kind"] == "power_line" }

    get map_risks_path(@map, networks: 1), as: :json
    item = response.parsed_body["items"].find { _1["kind"] == "power_line" }
    assert_equal "high", item["severity"]
    assert item["why"].present? && item["todo"].present?
    assert response.parsed_body["networks"]
  end

  test "a reader never gets the networks" do
    sign_in_as users(:alice)
    get map_risks_path(@map, networks: 1), as: :json
    assert_response :success
    assert_not response.parsed_body["networks"]
  end

  test "strangers are kept out" do
    sign_in_as users(:bob)
    get map_risks_path(@map), as: :json
    assert_response :not_found
  end
end

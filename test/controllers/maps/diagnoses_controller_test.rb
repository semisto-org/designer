require "test_helper"

class Maps::DiagnosesControllerTest < ActionDispatch::IntegrationTest
  setup do
    stub_request(:get, /re\.jrc\.ec\.europa\.eu/).to_return(status: 503)
    @map = maps(:ahinvaux)
    @line = @map.features.create!(layer: "networks", kind: "electric_line", properties: { "buried" => false, "height_m" => 4 },
                                  geometry: { "type" => "LineString", "coordinates" => [ [ 4.905, 50.341 ], [ 4.907, 50.341 ] ] })
  end

  def shapes = response.parsed_body["plan"]["shapes"].pluck("id")

  test "the page, then its reading" do
    sign_in_as users(:michael)
    get map_diagnosis_path(@map)
    assert_response :success

    get map_diagnosis_path(@map, format: :json)
    assert_response :success
    assert response.parsed_body["entitled"]
    assert_includes shapes, @line.id
  end

  test "a viewer reads it without the networks" do
    sign_in_as users(:alice)
    get map_diagnosis_path(@map, format: :json)
    assert_response :success
    assert_not_includes shapes, @line.id
  end

  test "strangers are kept out" do
    sign_in_as users(:bob)
    get map_diagnosis_path(@map, format: :json)
    assert_response :not_found
  end
end

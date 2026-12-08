require "test_helper"

class Maps::InterventionsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
  end

  test "an editor starts an intervention, keeps notes and closes it into a report" do
    sign_in_as users(:michael)
    post map_interventions_path(@map), params: { intervention: { title: "" } }, as: :json
    assert_response :created
    intervention = response.parsed_body["intervention"]
    assert_match "Intervention du", intervention["title"]
    assert_equal [ users(:michael).id ], intervention["people"].pluck("id")

    # A second start gives back the one under way.
    post map_interventions_path(@map), params: { intervention: { title: "Autre" } }, as: :json
    assert_response :ok
    assert_equal intervention["id"], response.parsed_body.dig("intervention", "id")

    patch map_intervention_path(@map, intervention["id"]), params: { intervention: { notes: "Paillé le massif B" } }, as: :json
    assert_response :success

    get map_interventions_path(@map), as: :json
    assert_equal intervention["id"], response.parsed_body.dig("current", "id")
    assert response.parsed_body["participants"].any? { _1["id"] == users(:michael).id }

    post close_map_intervention_path(@map, intervention["id"]), as: :json
    assert_response :success
    assert response.parsed_body["documentUrl"].include?("/maps/#{@map.id}/documents/")
    assert_match "Paillé le massif B", @map.interventions.last.map_document.file.download.force_encoding("UTF-8")
  end

  test "a reader sees the interventions, never starts one" do
    @map.interventions.create!(title: "Taille", started_at: 2.hours.ago, ended_at: 1.hour.ago)
    sign_in_as users(:alice)
    get map_interventions_path(@map), as: :json
    assert_response :success
    assert_equal [ "Taille" ], response.parsed_body["interventions"].pluck("title")
    post map_interventions_path(@map), as: :json
    assert_response :forbidden
  end
end

require "test_helper"

class Maps::FrostAlertsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
  end

  test "a reader asks for their own frost alert, changes the days and stops it" do
    sign_in_as users(:alice)
    get map_frost_alert_path(@map), as: :json
    assert_nil response.parsed_body["alert"]

    patch map_frost_alert_path(@map), params: { days_ahead: 4 }, as: :json
    assert_response :success
    assert_equal 4, response.parsed_body.dig("alert", "daysAhead")

    patch map_frost_alert_path(@map), params: { days_ahead: 2 }, as: :json
    assert_equal 1, @map.frost_alerts.count
    assert_equal 2, @map.frost_alerts.first.days_ahead

    patch map_frost_alert_path(@map), params: { days_ahead: 12 }, as: :json
    assert_response :unprocessable_entity

    get "/notification_preference", as: :json
    assert_equal [ { "mapId" => @map.id, "mapName" => @map.name, "daysAhead" => 2 } ], response.parsed_body["frostAlerts"]

    delete map_frost_alert_path(@map), as: :json
    assert_equal 0, @map.frost_alerts.count
  end

  test "someone outside the map cannot" do
    sign_in_as users(:bob)
    patch map_frost_alert_path(@map), params: { days_ahead: 4 }, as: :json
    assert_response :not_found
  end
end

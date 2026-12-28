require "test_helper"

class Maps::RiskChecksControllerTest < ActionDispatch::IntegrationTest
  setup { @map = maps(:ahinvaux) }

  test "an editor ticks a risk, ticks it again, and puts it back" do
    sign_in_as users(:michael)
    2.times do
      post map_risk_check_path(@map), params: { key: "rain:12", severity: "watch", feature_ids: [ 12 ] }, as: :json
      assert_response :created
    end
    assert_equal users(:michael).display_name, response.parsed_body.dig("seen", "by")
    assert_equal [ [ 12 ] ], @map.risk_checks.pluck(:feature_ids)

    delete map_risk_check_path(@map, key: "rain:12"), as: :json
    assert_response :no_content
    assert_empty @map.risk_checks
  end

  test "a malformed risk is refused" do
    sign_in_as users(:michael)
    post map_risk_check_path(@map), params: { key: "<b>", severity: "watch" }, as: :json
    assert_response :unprocessable_entity
  end

  test "a reader cannot tick, a stranger sees nothing" do
    sign_in_as users(:alice)
    post map_risk_check_path(@map), params: { key: "rain:12", severity: "watch" }, as: :json
    assert_response :forbidden
    sign_in_as users(:bob)
    post map_risk_check_path(@map), params: { key: "rain:12", severity: "watch" }, as: :json
    assert_response :not_found
  end
end

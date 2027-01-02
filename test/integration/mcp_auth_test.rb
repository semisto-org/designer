require "test_helper"
require "test_helpers/mcp_test_helper"

class McpAuthTest < ActionDispatch::IntegrationTest
  test "without a token: 401 pointing to the protected resource metadata" do
    post "/mcp", params: { jsonrpc: "2.0", id: 1, method: "tools/list" }.to_json, headers: McpTestHelper::MCP_HEADERS
    assert_response :unauthorized
    challenge = response.headers["WWW-Authenticate"]
    assert_match %r{\ABearer resource_metadata="http://www.example.com/.well-known/oauth-protected-resource/mcp"}, challenge
    assert_includes challenge, %(scope="maps:read maps:drafts")
    refute_includes challenge, "invalid_token"
    assert_equal "*", response.headers["access-control-allow-origin"]
  end

  test "an unknown token is rejected as invalid_token" do
    mcp_request("sdp_nope", "tools/list")
    assert_response :unauthorized
    assert_includes response.headers["WWW-Authenticate"], %(error="invalid_token")
  end

  test "a personal token initializes the session and lists the tools" do
    token = personal_token(users(:michael))
    body = mcp_request(token, "initialize", {
      protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" }
    })
    assert_response :success
    assert_equal "semisto-designer", body.dig("result", "serverInfo", "name")
    assert_includes body.dig("result", "instructions"), "brouillons"
    assert_nil response.headers["Mcp-Session-Id"]

    body = mcp_request(token, "tools/list")
    names = body.dig("result", "tools").map { |t| t["name"] }
    assert_equal %w[list_maps get_map list_features get_feature get_region_layers get_aerial_photo identify_at_point get_site_data trace_contour get_catchment get_view_from_point get_flow_axes find_keypoints trace_parallels get_storm_observations get_rain_harvest get_risks get_diagnosis get_season_signs get_element_functions get_design_phases get_master_plan get_section get_staking_plan list_territories get_territory get_hydrography geocode search_plants get_plant suggest_plant_corrections get_plant_reviews get_design_guide get_help get_my_plan list_teams list_interns get_project_sheet get_implementation_plan get_bioindicator_photo get_soil_samples get_soil_report get_offer get_document_theme list_tasks list_time_entries get_project_budget get_financial_overview get_team_workload list_discussion list_channels get_notifications list_feedback list_harvests list_plant_observations list_storage_readings list_documents get_document list_document_notes list_site_visits list_interventions list_photos get_photo list_drone_pilots list_drone_missions list_propagation_requests propose_features propose_sectors propose_zones propose_bubbles propose_feature_updates propose_deletions propose_palette propose_project_sheet propose_phases propose_presentation_slides propose_bioindicators propose_soil_results propose_offer_letter propose_document_theme withdraw_draft flag_risk propose_territory_items propose_territory_updates propose_territory_deletions withdraw_territory_drafts create_tasks update_tasks record_time_entries import_time_entries record_project_expenses record_client_invoices set_project_budget record_harvests record_plant_observations record_plant_looks record_storage_readings add_document update_document add_document_version convert_document_to_pdf add_photo update_photos delete_photos update_palette_budget create_upload attach_photos attach_documents import_from_url delete_documents rename_document_tag mark_for_deliverable prepare_offline_site], names
    propose = body.dig("result", "tools").find { |t| t["name"] == "propose_features" }
    assert_equal false, propose.dig("inputSchema", "additionalProperties")
    assert_equal false, propose.dig("annotations", "readOnlyHint")
    assert ApiToken.last.last_used_at.present?
  end

  test "revoked and expired tokens stop working" do
    token = personal_token(users(:michael))
    ApiToken.last.revoke!
    mcp_request(token, "tools/list")
    assert_response :unauthorized

    token = personal_token(users(:michael))
    ApiToken.last.update!(expires_at: 1.minute.ago)
    mcp_request(token, "tools/list")
    assert_response :unauthorized
  end

  test "strict input schemas reject unknown arguments" do
    token = personal_token(users(:michael))
    text, error = call_tool(token, "get_map", { map_id: maps(:ahinvaux).id, extra: 1 })
    assert error
    assert_match(/Invalid arguments/, text)
  end

  test "GET and DELETE are not allowed (stateless server)" do
    token = personal_token(users(:michael))
    get "/mcp", headers: { "Authorization" => "Bearer #{token}", "Accept" => "text/event-stream" }
    assert_response :method_not_allowed
    assert_equal "POST", response.headers["Allow"]
  end

  test "CORS preflight" do
    process :options, "/mcp", headers: { "Origin" => "http://localhost:6274", "Access-Control-Request-Method" => "POST" }
    assert_response :no_content
    assert_includes response.headers["access-control-allow-headers"], "Mcp-Protocol-Version"
  end

  test "rate limited per credential" do
    token = personal_token(users(:alice), access: "read")
    121.times { mcp_request(token, "ping") }
    assert_response :too_many_requests
    assert_equal "60", response.headers["Retry-After"]
  end
end

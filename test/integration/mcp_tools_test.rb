require "test_helper"
require_relative "../support/map_data_test_helper"
require "test_helpers/mcp_test_helper"
require "test_helpers/synthetic_terrain_helper"
require "test_helpers/soil_photos_helper"
require "test_helpers/photo_archive_test_helper"

class McpToolsTest < ActionDispatch::IntegrationTest
  include MapDataTestHelper
  include SyntheticTerrainHelper
  include SoilPhotosHelper
  include PhotoArchiveTestHelper

  setup do
    @map = maps(:ahinvaux)
    @owner = personal_token(users(:michael))
    @viewer = personal_token(users(:alice))
    @stranger = personal_token(users(:bob))
    @pipe = @map.features.create!(layer: "networks", kind: "water_pipe", name: "Conduite",
      geometry: { "type" => "LineString", "coordinates" => [ [ 4.904, 50.3401 ], [ 4.906, 50.3401 ] ] })
  end

  test "list_maps returns the maps the user can open, with their role" do
    data, error = call_tool(@owner, "list_maps")
    refute error
    map = data["maps"].sole
    assert_equal [ @map.id, "owner", "http://www.example.com/maps/#{@map.id}" ], map.values_at("id", "role", "url")

    data, = call_tool(@viewer, "list_maps")
    assert_equal "viewer", data["maps"].sole["role"]
    data, = call_tool(@stranger, "list_maps")
    assert_empty data["maps"]
    assert_equal({ "maps" => 0 }, AiAction.last.result)
  end

  test "get_map gives the boundary, parcels, project sheet and what the connection may do" do
    @map.update!(project: { "ambitions" => { "goals" => [ "food_autonomy" ] } }, parcels: [ "91034A0123/00B000" ])
    data, error = call_tool(@owner, "get_map", { map_id: @map.id })
    refute error
    assert_equal "MultiPolygon", data.dig("boundary", "type")
    assert_equal [ "food_autonomy" ], data.dig("project", "ambitions", "goals")
    assert_equal [ "91034A0123/00B000" ], data["parcels"]
    assert_equal 2, data["centroid"].size
    assert data["area_m2"].positive?
    assert data.dig("permissions", "propose_drafts")
    assert_equal 1, data.dig("elements", "by_layer", "networks", "active")
    assert_equal "Zone", data.dig("known_kinds", "zone")
    assert_equal [], data.dig("implementation", "phases")
    assert_nil data["reader_guide"], "the reader's guide is for readers"
    assert_equal AiAction.last.map, @map

    data, = call_tool(@viewer, "get_map", { map_id: @map.id })
    assert_nil data.dig("elements", "by_layer", "networks"), "networks are hidden from viewers"
    refute data.dig("permissions", "propose_drafts")
    assert_equal "tu-as-recu-le-plan-de-ton-jardin", data.dig("reader_guide", "slug")
    assert_equal "http://www.example.com/help/tu-as-recu-le-plan-de-ton-jardin", data.dig("reader_guide", "url")

    text, error = call_tool(@stranger, "get_map", { map_id: @map.id })
    assert error
    assert_match(/introuvable/, text)
    assert_nil AiAction.last.map, "no journal entry on a map the user cannot open"
  end

  test "get_map gives the sector analysis, sun included, and the links to print the design" do
    @map.features.create!(layer: "notes", kind: "sector", geometry: Sectors::Arc.for_map(@map, from_deg: 300, to_deg: 40),
      name: "Bise", properties: { "sector_type" => "cold_wind", "sector_season" => "winter", "from_deg" => 300, "to_deg" => 40 })
    data, error = call_tool(@viewer, "get_map", { map_id: @map.id })
    refute error
    sun = data.dig("sectors", "sun").to_h { [ _1["type"], _1 ] }
    assert_operator sun.dig("summer_sun", "from_deg"), :<, 90
    assert_match(/\Ade (NE|ENE) à (NO|ONO)\z/, sun.dig("summer_sun", "directions"))
    sector = data.dig("sectors", "drawn").sole
    assert_equal [ "cold_wind", "winter", 300.0, 40.0, "de ONO à NE", "Bise" ], sector.values_at("sector_type", "season", "from_deg", "to_deg", "directions", "name")
    assert_equal "wind", sector["group"]
    assert_equal %w[sun wind], data.dig("sectors", "groups")
    assert_equal "http://www.example.com/maps/#{@map.id}?sectors=all", data.dig("sectors", "show_url")
    assert_equal "http://www.example.com/maps/#{@map.id}?export=book", data.dig("exports", "book_pdf_url")
    assert_equal "http://www.example.com/maps/#{@map.id}?export=plan&plant_list=1", data.dig("exports", "plan_pdf_with_plant_list_url")
    assert_equal "http://www.example.com/maps/#{@map.id}/palette/labels", data.dig("exports", "plant_labels_url")
    assert_equal "http://www.example.com/maps/#{@map.id}/dossier", data.dig("exports", "dossier_url")
  end

  test "get_map lists the views of the « Jeu de plans », each with its scale and zone" do
    zone = @map.features.create!(layer: "drawings", kind: "zone", name: "A1", geometry: { "type" => "Polygon", "coordinates" => [ [ [ 4.906, 50.341 ], [ 4.9062, 50.341 ], [ 4.9062, 50.3412 ], [ 4.906, 50.341 ] ] ] })
    @map.print_views.create!(title: "Ensemble", scale: 200, paper: "A3", orientation: "landscape", longitude: 4.906, latitude: 50.341)
    @map.print_views.create!(title: "Massif A1", scale: 50, paper: "A3", orientation: "portrait", longitude: 4.9061, latitude: 50.3411, zone:)
    data, error = call_tool(@viewer, "get_map", { map_id: @map.id })
    refute error
    set = data.dig("exports", "plan_set")
    assert_equal "http://www.example.com/maps/#{@map.id}?export=set&plant_list=1", set["url"]
    assert_equal [ [ "Ensemble", "1:200", nil ], [ "Massif A1", "1:50", "A1" ] ], set["views"].map { _1.values_at("title", "scale", "zone_name") }
  end

  test "get_map tells the owner about the public view and what it brought, never the others" do
    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    refute data.dig("publication", "published")
    assert_match(/Publier/, data.dig("publication", "note"))

    publication = MapPublication.publish!(@map, by: users(:michael), title: "Le verger")
    publication.update!(views_count: 31)
    MapTrial.create!(center: "POINT(4.9 50.3)", source_publication: publication)
    users(:bob).update!(source_publication: publication)
    @map.touch

    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    shown = data["publication"]
    assert shown["published"]
    assert shown["stale"], "the map changed since the snapshot"
    assert_equal "http://www.example.com#{publication.public_path}", shown["url"]
    assert_equal [ 31, 1, 1 ], shown.values_at("views", "places_tried", "gardens_started")
    refute shown.to_s.include?("bob"), "numbers, never names"

    data, = call_tool(@viewer, "get_map", { map_id: @map.id })
    assert_nil data["publication"]
  end

  test "get_map gives the offer's versions and the accepted budget, to the team only" do
    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_nil data["offer"], "a personal account never sees an offer"

    users(:michael).update!(account_kind: "professional")
    offer = Offer.build_for(@map)
    offer.inputs = offer.inputs.merge(
      "scope" => [ { "label" => "Jardin-forêt", "planting_type" => "forest_garden", "measure" => 2_000 } ],
      "co_management" => { "enabled" => true, "years" => [ 4, 2 ], "one_way_km" => 10 }
    )
    offer.save!
    offer.save_version!(user: users(:michael)).update!(status: "sent")
    accepted = offer.save_version!(user: users(:michael), note: "Signée")
    accepted.update!(status: "accepted")

    data, error = call_tool(@owner, "get_map", { map_id: @map.id })
    refute error
    assert_equal "http://www.example.com/maps/#{@map.id}/offer", data.dig("offer", "url")
    assert_equal [ %w[V1 sent], %w[V2 accepted] ], data.dig("offer", "versions").map { _1.values_at("label", "status") }
    budget = data.dig("offer", "accepted")
    totals = accepted.result["totals"]
    assert_equal [ 2, "Signée", totals["total_tvac"] ], budget.values_at("number", "note", "total_tvac")
    assert budget["total_htva"].positive?
    assert_operator budget["total_htva"], :<, budget["total_tvac"]
    co_management = budget["co_management"]
    assert_equal [ 4, 2 ], co_management["years"].map { _1["half_days"] }
    assert_in_delta budget["total_htva"], budget["services_htva"] + budget["plants_supplies_htva"] + accepted.result["co_management"]["amount_htva"], 0.02
    assert budget["phases"].all? { _1["enabled"] }
    assert_in_delta totals["services_price_tvac"] / 1.21, budget["services_htva"], 0.01
    assert budget["hours_max"] >= budget["hours_min"]
    assert budget["hours_min"].positive?

    data, = call_tool(@viewer, "get_map", { map_id: @map.id })
    assert_nil data["offer"], "a viewer (maybe the client) never sees the offer"
  end

  test "get_offer reads the offer and its client document; propose_offer_letter leaves a draft for the team" do
    error_text, error = call_tool(@owner, "get_offer", { map_id: @map.id })
    assert error, "a personal account prices nothing"
    assert_match(/réservée/, error_text)

    users(:michael).update!(account_kind: "professional")
    data, error = call_tool(@owner, "get_offer", { map_id: @map.id })
    refute error
    assert_equal "http://www.example.com/maps/#{@map.id}/offer/preview", data["preview_url"]
    assert_equal "cover", data["sections"].first["key"]
    assert_nil data["letter"]
    assert data["budget"]["total_tvac"]

    letter = "Bonjour {client},\n\n" + ("En descendant vers le bois, nous avons vu tout ce que la parcelle peut devenir. " * 4)
    data, error = call_tool(@owner, "propose_offer_letter", { map_id: @map.id, body: letter, rationale: "Fiche projet et notes de la visite du 2 novembre." })
    refute error, data
    assert_equal "http://www.example.com/maps/#{@map.id}/offer#document", data["review_url"]
    draft = @map.reload.offer.inputs.dig("document", "letter_draft")
    assert_equal letter.strip, draft["body"]
    assert_nil @map.offer.inputs.dig("document", "letter"), "the letter only changes when the team takes the draft"

    data, = call_tool(@owner, "get_offer", { map_id: @map.id })
    assert data["letter_draft"]["body"].start_with?("Bonjour")

    _, error = call_tool(@viewer, "propose_offer_letter", { map_id: @map.id, body: letter, rationale: "Fiche projet et notes." })
    assert error, "a viewer (maybe the client) proposes nothing"

    offer = @map.offer
    offer.add_formula(name: "Co-design")
    offer.save!
    data, = call_tool(@owner, "get_offer", { map_id: @map.id })
    assert_equal [ "Formule 1", "Co-design" ], data["formulas"].map { _1["name"] }
    assert data["formulas"].all? { _1["total_tvac"] }
  end

  test "get_document_theme reads a charter; propose_document_theme leaves it as a proposal on the page" do
    data, error = call_tool(@owner, "get_document_theme")
    refute error, data
    assert_equal DocumentTheme::DEFAULTS["heading_font"], data["applies"]["heading_font"]
    assert_equal "http://www.example.com/account/charte", data["url"]
    assert_includes data["fonts"].map { _1["key"] }, "lora"

    data, error = call_tool(@owner, "propose_document_theme", { heading_color: "#5B5781", body_font: "inter", rationale: "Le Design System Semisto (colors_and_type.css)." })
    refute error, data
    assert_equal({ "heading_color" => "#5b5781", "body_font" => "inter" }, data["proposed"])
    user = users(:michael).reload
    assert_equal({}, user.document_theme, "nothing changes before the person takes it")
    assert_equal "#5b5781", user.document_theme_draft.dig("theme", "heading_color")
    assert_equal "#5b5781", call_tool(@owner, "get_document_theme").first.dig("pending_proposal", "fields", "heading_color")

    _, error = call_tool(@owner, "propose_document_theme", { footer: "  ", rationale: "Rien de neuf à proposer." })
    assert error, "an empty proposal is refused"

    team = Organization.create_with_admin!(users(:bob), name: "Autre équipe")
    error_text, error = call_tool(@owner, "propose_document_theme", { team_id: team.id, accent_color: "#afbd00", rationale: "Le Design System de l'équipe." })
    assert error, "not a member of that team"
    assert_match(/introuvable/, error_text)
    team.memberships.create!(user: users(:michael), role: "member")
    data, error = call_tool(@owner, "propose_document_theme", { team_id: team.id, accent_color: "#afbd00", rationale: "Le Design System de l'équipe." })
    refute error, data
    assert_equal "http://www.example.com/teams/#{team.id}/charte", data["review_url"]
    assert_equal false, call_tool(@owner, "get_document_theme", { team_id: team.id }).first["can_change"]
  end

  test "get_map counts the palette like its table: planted, still to plant, its price and what is left to buy" do
    apple = plant_species(:apple)
    apple.update!(invasive_countries: [ "BE" ])
    @map.palette_items.create!(species: apple, unit_price: 10)
    spot = { "type" => "Point", "coordinates" => [ 4.905, 50.3402 ] }
    @map.features.create!(layer: "plants", kind: "plant", geometry: spot, properties: { "species_id" => apple.id })
    @map.features.create!(layer: "plants", kind: "plant", geometry: spot, properties: { "species_id" => apple.id, "planted_on" => "2025-11-15" })

    data, error = call_tool(@owner, "get_map", { map_id: @map.id })
    refute error
    entry = data["palette"].find { _1["species_id"] == apple.id }
    assert_equal [ 2, 1, 1, 10.0 ], entry.values_at("planned", "planted", "to_plant", "unit_price_eur")
    assert_equal "invasive", entry["excluded_by"]
    assert_equal({ "to_buy_eur" => 10.0, "total_eur" => 20.0 }, data["palette_budget"])
    # The planting season, as the phone's rounds walk it.
    assert_operator data["planting_round"]["to_plant"], :>=, 1
    assert_equal PlantingRound.new(@map).as_json.deep_stringify_keys, data["planting_round"]
    assert_equal %w[checked due open since], data["planting_round"]["take"].keys.sort
  end

  test "a reader's AI never gets the palette's prices and suppliers, nor the designer's soil notes" do
    apple = plant_species(:apple)
    @map.palette_items.create!(species: apple, unit_price: 18, supplier: "Pépinière du Bocq", target_count: 12)
    @map.soil_samples.create!(label: "Point 3", notes: "Analyse offerte, ne pas le dire au client", created_by: users(:michael))

    data, error = call_tool(@viewer, "get_map", { map_id: @map.id })
    refute error
    entry = data["palette"].find { _1["species_id"] == apple.id }
    assert_equal 12, entry["target_count"]
    refute entry.key?("unit_price_eur")
    refute entry.key?("supplier")
    assert_nil data["palette_budget"]
    samples, = call_tool(@viewer, "get_soil_samples", { map_id: @map.id })
    refute samples["samples"].first.key?("notes")

    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_equal [ 18.0, "Pépinière du Bocq" ], data["palette"].find { _1["species_id"] == apple.id }.values_at("unit_price_eur", "supplier")
    samples, = call_tool(@owner, "get_soil_samples", { map_id: @map.id })
    assert_equal "Analyse offerte, ne pas le dire au client", samples["samples"].first["notes"]
  end

  test "update_palette_budget notes the price, size, supplier and target of palette lines, and nothing else" do
    hazel = @map.palette_items.create!(species: plant_species(:alder), target_count: 100, role: "hedge", unit_price: 2, supplier: "Ancienne")
    draft = @map.palette_items.create!(species: plant_species(:apple), status: "draft", source: "ai", rationale: "Proposé par l'IA.")
    items = [
      { palette_item_id: hazel.id, unit_price: 1.2, size: "60/90 racines nues", supplier: nil, target_count: 120 },
      { palette_item_id: draft.id, unit_price: 5 },
      { palette_item_id: 999_999, unit_price: 5 }
    ]
    data, error = call_tool(@owner, "update_palette_budget", { map_id: @map.id, items: })
    refute error, data
    hazel.reload
    assert_equal [ 1.2, "60/90 racines nues", nil, 120, "hedge" ], [ hazel.unit_price.to_f, hazel.size, hazel.supplier, hazel.target_count, hazel.role ]
    assert_equal [ 1, 2 ], data["rejected"].map { _1["index"] }
    assert_match(/introuvable/, data["rejected"][0]["error"])
    assert_nil draft.reload.unit_price, "a draft waits for the human"
    assert_equal({ "updated" => 1, "rejected" => 2 }, AiAction.last.result)
    assert_equal "http://www.example.com/maps/#{@map.id}/palette", data["url"]

    _, error = call_tool(@owner, "update_palette_budget", { map_id: @map.id, items: [ { palette_item_id: hazel.id, role: "food" } ] })
    assert error, "only budget fields"
    text, error = call_tool(@viewer, "update_palette_budget", { map_id: @map.id, items: [ { palette_item_id: hazel.id, unit_price: 3 } ] })
    assert error, text
    assert_equal 1.2, hazel.reload.unit_price.to_f
  end

  test "update_palette_budget prices a species drawn on the map that is not in the palette yet" do
    elder = plant_species(:apple)
    @map.features.create!(layer: "plants", kind: "plant", geometry: { "type" => "Point", "coordinates" => [ 4.905, 50.3402 ] },
                          properties: { "species_id" => elder.id })
    data, error = call_tool(@owner, "update_palette_budget", { map_id: @map.id, items: [
      { species_id: elder.id, unit_price: 18, supplier: "Pépinière du coin" },
      { species_id: 999_999, unit_price: 1 },
      { unit_price: 1, size: "pot" }
    ] })
    refute error, data
    item = @map.palette_items.find_by!(species: elder, variety_id: nil)
    assert_equal [ 18.0, "Pépinière du coin", "active", users(:michael) ], [ item.unit_price.to_f, item.supplier, item.status, item.created_by ]
    assert_equal [ 1, 2 ], data["rejected"].map { _1["index"] }

    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_equal 18.0, data["palette_budget"]["total_eur"]
  end

  test "get_map budgets a plant with no plant drawn on the map from its target" do
    @map.palette_items.create!(species: plant_species(:alder), unit_price: 1.2, target_count: 100)
    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_equal({ "to_buy_eur" => 120.0, "total_eur" => 120.0 }, data["palette_budget"])
  end

  test "get_map gives the bio-indicator plants noted on the terrain and what they point to" do
    @map.bioindicator_observations.create!(catalog_key: "ortie", abundance: "dominant", location: [ 4.906, 50.341 ])
    data, error = call_tool(@viewer, "get_map", { map_id: @map.id })
    refute error
    nettle = data.dig("bioindicators", "observations").first
    assert_equal "Ortie dioïque", nettle["name"]
    assert_equal [ 4.906, 50.341 ], nettle["location"]
    assert_includes nettle["indicators"], "nitrogen_rich"
    assert_nil nettle["photo_id"]
    assert_includes data.dig("bioindicators", "summary").map { |row| row["key"] }, "nitrogen_rich"
  end

  test "get_design_guide lists the chapters, then serves one" do
    data, error = call_tool(@viewer, "get_design_guide")
    refute error
    assert_equal "method", data["start_with"]
    assert_equal DesignGuide.topics, data["chapters"].map { |c| c["topic"] }
    assert_nil AiAction.last.map

    data, error = call_tool(@viewer, "get_design_guide", { topic: "water" })
    refute error
    assert_equal "water", data["topic"]
    assert_match(/contour/, data["guide"])
    refute_includes data["other_chapters"].map { |c| c["topic"] }, "water"
    assert_equal({ "topic" => "water" }, AiAction.last.result)

    text, error = call_tool(@viewer, "get_design_guide", { topic: "nope" })
    assert error, "an unknown topic is refused by the schema or the tool"
    assert text.present?
  end

  test "get_help lists the guides, searches them and serves one with absolute links" do
    data, error = call_tool(@viewer, "get_help")
    refute error
    assert_includes data["guides"].map { |g| g["slug"] }, "connecter-son-ia"

    data, = call_tool(@viewer, "get_help", { query: "baisière" })
    assert_includes data["guides"].map { |g| g["slug"] }, "tracer-sur-la-courbe-et-le-keyline"
    assert data["guides"].first["excerpt"].present?

    data, error = call_tool(@viewer, "get_help", { slug: "le-soleil-et-l-horizon" })
    refute error
    assert_equal "le-soleil-et-l-horizon", data["slug"]
    assert_match %r{/help/le-soleil-et-l-horizon\z}, data["url"]
    assert_includes data["guide"], "**Ouvrir le panneau Soleil** (un bouton du guide"
    refute_includes data["guide"], "action:panel"
    refute_match %r{\]\(/}, data["guide"]
    assert_equal({ "slug" => "le-soleil-et-l-horizon" }, AiAction.last.result)

    text, error = call_tool(@viewer, "get_help", { slug: "nope" })
    assert error
    assert_match(/introuvable/, text)
  end

  test "the server instructions send the agent to the design guide" do
    body = mcp_request(@viewer, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } })
    assert_match(/get_design_guide/, body.dig("result", "instructions"))
  end

  test "list_features filters and hides networks unless an editor asks" do
    data, = call_tool(@owner, "list_features", { map_id: @map.id })
    assert_equal [ "pond" ], data["features"].map { |f| f.dig("properties", "kind") }
    assert_equal "hidden", data["networks"]

    data, = call_tool(@owner, "list_features", { map_id: @map.id, include_networks: true })
    assert_equal %w[pond water_pipe], data["features"].map { |f| f.dig("properties", "kind") }.sort

    data, = call_tool(@viewer, "list_features", { map_id: @map.id, include_networks: true })
    assert_equal [ "pond" ], data["features"].map { |f| f.dig("properties", "kind") }
    assert_match(/éditeurs/, data["note"])

    data, = call_tool(@owner, "list_features", { map_id: @map.id, layer: "plants" })
    assert_empty data["features"]
    data, = call_tool(@owner, "list_features", { map_id: @map.id, bbox: [ 4.9049, 50.3399, 4.9053, 50.3403 ] })
    assert_equal 1, data["count"]
    data, = call_tool(@owner, "list_features", { map_id: @map.id, bbox: [ 5.0, 50.0, 5.1, 50.1 ] })
    assert_equal 0, data["count"]
    text, error = call_tool(@owner, "list_features", { map_id: @map.id, bbox: [ 5.1, 50.0, 5.0, 50.1 ] })
    assert error
    assert_match(/bbox/, text)
  end

  test "list_features separates what is on the land from what is still a project" do
    house = @map.features.create!(layer: "existing", kind: "building", name: "Maison à construire", geometry: square(lng: 4.91),
                                  properties: { "planned" => true, "height_m" => 7 })
    data, = call_tool(@owner, "list_features", { map_id: @map.id, situation: "planned" })
    assert_equal [ house.id ], data["features"].map { |f| f["id"] }
    assert_equal true, data["features"].first.dig("properties", "planned")
    data, = call_tool(@owner, "list_features", { map_id: @map.id, situation: "on_the_ground" })
    assert_equal [ "pond" ], data["features"].map { |f| f.dig("properties", "kind") }
  end

  test "list_features says which plants are support plants, from their palette role or their sheet" do
    @map.palette_items.create!(species: plant_species(:alder), role: "support")
    alder = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.906),
                                  properties: { "species_id" => plant_species(:alder).id, "support_until" => 8, "training" => "chop_and_drop" })
    apple = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9061),
                                  properties: { "species_id" => plant_species(:apple).id })
    kept = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9062),
                                 properties: { "species_id" => plant_species(:alder).id, "succession" => "productive" })
    data, = call_tool(@owner, "list_features", { map_id: @map.id, layer: "plants" })
    by_id = data["features"].index_by { |f| f["id"] }
    assert_equal true, by_id[alder.id].dig("properties", "support")
    assert_equal 8, by_id[alder.id].dig("properties", "support_until")
    assert_nil by_id[apple.id].dig("properties", "support")
    assert_nil by_id[kept.id].dig("properties", "support")
  end

  test "list_features gives the lower strata a pollard or a coppice shows on the map" do
    pollard = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.906),
                                    properties: { "species_id" => plant_species(:alder).id, "training" => "pollard" })
    coppice = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9061),
                                    properties: { "species_id" => plant_species(:apple).id, "training" => "coppice" })
    free = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.9062),
                                 properties: { "species_id" => plant_species(:alder).id })
    data, = call_tool(@owner, "list_features", { map_id: @map.id, layer: "plants" })
    by_id = data["features"].index_by { |f| f["id"] }
    assert_equal "sub_canopy", by_id[pollard.id].dig("properties", "trained_strata")
    assert_equal "shrub", by_id[coppice.id].dig("properties", "trained_strata")
    assert_nil by_id[free.id].dig("properties", "trained_strata")
  end

  test "list_features paginates with after_id and can drop geometries" do
    3.times { |i| @map.features.create!(layer: "plants", kind: "tree", name: "Arbre #{i}", geometry: point(lng: 4.906 + i * 0.0001)) }
    data, = call_tool(@owner, "list_features", { map_id: @map.id, layer: "plants", limit: 2, include_geometry: false })
    assert_equal 2, data["count"]
    assert_equal 3, data["total"]
    assert_nil data["features"].first["geometry"]
    data, = call_tool(@owner, "list_features", { map_id: @map.id, layer: "plants", limit: 2, after_id: data["next_after_id"] })
    assert_equal [ "Arbre 2" ], data["features"].map { |f| f.dig("properties", "name") }
    assert_nil data["next_after_id"]
  end

  test "get_feature returns measures, and hides networks from viewers" do
    data, error = call_tool(@viewer, "get_feature", { map_id: @map.id, feature_id: map_features(:pond).id })
    refute error
    assert_in_delta 316, data.dig("measures", "area_m2"), 30
    assert_equal "Mare du verger", data.dig("properties", "name")
    assert data.dig("element_guide", "what").present?, "a pond carries its guide"

    _, error = call_tool(@viewer, "get_feature", { map_id: @map.id, feature_id: @pipe.id })
    assert error
    _, error = call_tool(@owner, "get_feature", { map_id: @map.id, feature_id: @pipe.id })
    refute error
  end

  test "list_features and get_feature tell each element's permaculture zone" do
    data, = call_tool(@owner, "list_features", { map_id: @map.id })
    assert_nil data["features"].sole.dig("properties", "permaculture_zone"), "no zone before any is drawn"

    pond = map_features(:pond)
    ring = [ [ 4.9, 50.336 ], [ 4.91, 50.336 ], [ 4.91, 50.344 ], [ 4.9, 50.344 ], [ 4.9, 50.336 ] ]
    zone = @map.features.create!(layer: "notes", kind: "permaculture_zone", properties: { "zone_number" => 3 }, geometry: { "type" => "Polygon", "coordinates" => [ ring ] })
    data, = call_tool(@owner, "list_features", { map_id: @map.id })
    by_id = data["features"].index_by { |f| f["id"] }
    assert_equal 3, by_id[pond.id].dig("properties", "permaculture_zone")
    assert_equal 3, by_id[zone.id].dig("properties", "zone_number")
    assert_nil by_id[zone.id].dig("properties", "permaculture_zone")

    data, = call_tool(@viewer, "get_feature", { map_id: @map.id, feature_id: pond.id })
    assert_equal 3, data.dig("properties", "permaculture_zone")
  end

  test "get_region_layers lists the region catalogue" do
    regions(:wallonia).layers.create!(key: "sols", name: "Carte des sols", url: "https://geoservices.example/sols", identify_url: "https://geoservices.example/sols/identify",
                                      options: { legend: { items: [ { label: "Ravin", color: "#000000", shape: "line" } ] } })
    data, error = call_tool(@viewer, "get_region_layers", { map_id: @map.id })
    refute error
    assert_equal [ [ "sols", true ] ], data["layers"].map { |l| [ l["key"], l["identifiable"] ] }
    assert_equal "Ravin", data["layers"].sole.dig("legend", "items", 0, "label")
    assert_equal "wallonia", data.dig("region", "key")
  end

  test "get_region_layers lists the aerial photos through time" do
    seed_wallonia_photos
    stub_photo("ORTHO_2022_ETE", jpeg([ 255, 255, 255 ]))
    data, error = call_tool(@viewer, "get_region_layers", { map_id: @map.id })
    refute error
    photos = data["aerial_photos"]
    assert_equal %w[ortho_1971 ortho_2022_ete ortho_2026], photos.pluck("key")
    assert_equal false, photos.second["covers_map"]
    assert_equal "ortho_2026_ir", photos.last["infrared_key"]
    assert_equal "ortho_2026", data["layers"].find { |l| l["key"] == "ortho_2026_ir" }["infrared_of"]
  end

  test "get_aerial_photo shows the terrain in one year, its outline in yellow" do
    seed_wallonia_photos
    stub_photo("ORTHO_1971", jpeg([ 90, 90, 90 ], size: 256))
    body = mcp_request(@viewer, "tools/call", { name: "get_aerial_photo", arguments: { map_id: @map.id, photo: "ortho_1971" } })
    result = body.fetch("result")
    refute result["isError"], result.dig("content", 0, "text")
    data = result["structuredContent"]
    assert_equal [ "ortho_1971", 1971, false ], data.values_at("photo", "year", "infrared")
    assert_equal %w[ortho_1971 ortho_2022_ete ortho_2026], data["other_photos"].pluck("key")
    assert data["outline"]
    image = result["content"].find { |c| c["type"] == "image" }
    pixels = Vips::Image.new_from_buffer(Base64.decode64(image["data"]), "")
    assert_operator pixels.width, :<=, 1024
    assert_operator pixels.extract_band(0).max, :>, 200, "the yellow outline"
    assert_requested :get, /ORTHO_1971\/MapServer\/WMSServer.*WIDTH=/
  end

  test "get_aerial_photo opens on the default photo, gives its infrared twin, refuses an unknown one" do
    seed_wallonia_photos
    stub_photo("ORTHO_2026_PRINTEMPS_IR", jpeg([ 200, 40, 40 ], size: 256))
    data, error = call_tool(@viewer, "get_aerial_photo", { map_id: @map.id, infrared: true })
    refute error
    assert_equal [ "ortho_2026_ir", true ], data.values_at("photo", "infrared")

    text, error = call_tool(@viewer, "get_aerial_photo", { map_id: @map.id, photo: "ortho_1971", infrared: true })
    assert error
    assert_match(/infrarouge/, text)
    text, error = call_tool(@viewer, "get_aerial_photo", { map_id: @map.id, photo: "ortho_1850" })
    assert error
    assert_match(/ortho_1971/, text)
  end

  test "get_aerial_photo says when the region's service is down" do
    seed_wallonia_photos
    stub_request(:get, /ORTHO_2026_PRINTEMPS\/MapServer/).to_return(status: 503)
    text, error = call_tool(@viewer, "get_aerial_photo", { map_id: @map.id })
    assert error
    assert_match(/ne répond pas/, text)
  end

  test "identify_at_point asks the region layers, near the terrain only" do
    seed_wallonia_layers
    stub_identify("SOL_SOUS_SOL/CNSW", "identify_sols.json")
    data, error = call_tool(@owner, "identify_at_point", { map_id: @map.id, lng: 4.907, lat: 50.341, layers: %w[sols] })
    refute error
    assert_equal "ok", data["results"].sole.dig("result", "status")

    text, error = call_tool(@owner, "identify_at_point", { map_id: @map.id, lng: 5.5, lat: 50.5 })
    assert error
    assert_match(/1000 m/, text)
  end

  test "identify_at_point reports a layer whose service does not answer" do
    seed_wallonia_layers
    stub_request(:get, SPW_REST).to_return(status: 503)
    data, error = call_tool(@owner, "identify_at_point", { map_id: @map.id, lng: 4.907, lat: 50.341, layers: %w[sols] })
    refute error
    assert_match(/n.a pas répondu à temps/, data["results"].sole["error"])
  end

  test "trace_contour gives the contour line through a point, or asks for the relief" do
    centre = @map.boundary.centroid
    text, error = call_tool(@viewer, "trace_contour", { map_id: @map.id, lng: centre.x, lat: centre.y })
    assert error
    assert_match(/Eau et relief/, text)

    synthetic_terrain(@map) { |_dx, dy| 200 + dy * 0.1 }
    data, error = call_tool(@viewer, "trace_contour", { map_id: @map.id, lng: centre.x, lat: centre.y })
    refute error
    assert_equal "LineString", data.dig("geometry", "type")
    assert_in_delta 200, data["elevation_m"], 0.05
    assert data["length_m"].positive?
    assert_equal 1.0, data["cell_size_m"]
    assert_equal "trace_contour", AiAction.last.tool
  end

  test "get_catchment gives what drains into a pond or a point" do
    centre = @map.boundary.centroid
    synthetic_terrain(@map) { |_dx, dy| 200 + dy * 0.1 }
    pond = @map.features.create!(layer: "water", kind: "pond", properties: { "depth_m" => 1 },
      geometry: { "type" => "Polygon", "coordinates" => [ [ [ -1, -1 ], [ 1, -1 ], [ 1, 1 ], [ -1, 1 ], [ -1, -1 ] ].map { |x, y| [ centre.x + x * 0.00003, centre.y + y * 0.00002 ] } ] })

    data, error = call_tool(@viewer, "get_catchment", { map_id: @map.id, feature_id: pond.id })
    refute error
    assert data["area_m2"].positive?
    assert data["beyond_relief"]
    assert_includes %w[Polygon MultiPolygon], data.dig("geometry", "type")
    assert_equal "get_catchment", AiAction.last.tool

    data, error = call_tool(@viewer, "get_catchment", { map_id: @map.id, lng: centre.x, lat: centre.y })
    refute error
    assert_equal [ centre.x, centre.y ], data["point"]

    text, error = call_tool(@viewer, "get_catchment", { map_id: @map.id })
    assert error
    assert_match(/feature_id/, text)
  end

  test "get_view_from_point says what one will see of the design from a point, and links the window" do
    centre = @map.boundary.centroid
    synthetic_terrain(@map) { |_dx, _dy| 200 }
    # An alder 20 m north of the point, an apple 20 m east, both planned (planted today).
    north = @map.features.create!(layer: "plants", kind: "plant", name: "Aulne du nord",
      geometry: { "type" => "Point", "coordinates" => [ centre.x, centre.y + 0.00018 ] },
      properties: { "species_id" => plant_species(:alder).id })
    @map.features.create!(layer: "plants", kind: "plant",
      geometry: { "type" => "Point", "coordinates" => [ centre.x + 0.00028, centre.y ] },
      properties: { "species_id" => plant_species(:apple).id })
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Vieux chêne",
      geometry: { "type" => "Point", "coordinates" => [ centre.x, centre.y - 0.00018 ] }, properties: { "height_m" => 18 })

    data, error = call_tool(@viewer, "get_view_from_point", { map_id: @map.id, lng: centre.x, lat: centre.y })
    refute error
    assert_equal 2, data["plants_total"], "the trees already there are in the landscape, not counted"
    alder = data["plants"].find { |p| p["feature_id"] == north.id }
    assert_in_delta 20, alder["distance_m"], 1
    assert_includes [ 0, 360 ], alder["bearing_deg"]
    assert alder["height_m"] > 4, "an alder grows tall in 15 years"
    assert alder["top_angle_deg"].positive?
    assert_equal 15, data["year"]
    assert_equal "terrain", data["relief"]
    assert_match %r{/maps/#{@map.id}/window\?}, data["window_url"]
    assert_equal "get_view_from_point", AiAction.last.tool

    # Looking east with a narrow field: only the apple.
    data, = call_tool(@viewer, "get_view_from_point", { map_id: @map.id, lng: centre.x, lat: centre.y, heading: 90, field_of_view: 40, year: 5 })
    assert_equal [ 90 ], data["plants"].map { |p| p["bearing_deg"] }
    assert_match(/heading=90/, data["window_url"])
    assert_match(/year=5/, data["window_url"])

    # A planned hedge 30 m south, running east–west: seen at its nearest point, growing.
    hedge = @map.features.create!(layer: "structures", kind: "hedge",
      geometry: { "type" => "LineString", "coordinates" => [ [ centre.x - 0.0003, centre.y - 0.00027 ], [ centre.x + 0.0003, centre.y - 0.00027 ] ] },
      properties: { "planned" => true, "height_m" => 2.5 })
    young, = call_tool(@viewer, "get_view_from_point", { map_id: @map.id, lng: centre.x, lat: centre.y, year: 1 })
    grown, = call_tool(@viewer, "get_view_from_point", { map_id: @map.id, lng: centre.x, lat: centre.y, year: 15 })
    seen = grown["hedges"].sole
    assert_equal [ hedge.id, "hedge" ], seen.values_at("feature_id", "kind")
    assert_in_delta 30, seen["distance_m"], 1.5
    assert_equal 180, seen["bearing_deg"]
    assert_in_delta 2.5, seen["height_m"], 0.05, "kept at the height noted on it"
    assert_operator young["hedges"].sole["height_m"], :<, seen["height_m"]

    text, error = call_tool(@viewer, "get_view_from_point", { map_id: @map.id, lng: centre.x + 0.1, lat: centre.y })
    assert error
    assert text.present?
  end

  test "get_section cuts the land along a line, with each plant at year 5, 15 and 30, and links the editor" do
    centre = @map.boundary.centroid
    synthetic_terrain(@map) { |_dx, dy| 200 + dy * 0.05 }
    alder = @map.features.create!(layer: "plants", kind: "plant", name: "Aulne",
      geometry: { "type" => "Point", "coordinates" => [ centre.x, centre.y ] }, properties: { "species_id" => plant_species(:alder).id })
    line = [ [ centre.x, centre.y - 0.0003 ], [ centre.x, centre.y + 0.0003 ] ]

    data, error = call_tool(@viewer, "get_section", { map_id: @map.id, line: })
    refute error
    plant = data["plants"].find { _1["id"] == alder.id }
    assert_operator plant.dig("sizes", "year15", "h"), :>, plant.dig("sizes", "year5", "h")
    assert_equal "terrain", data["relief"]
    assert_in_delta 5, data.dig("profile", "meanSlopePct"), 0.3
    assert_operator data.dig("profile", "endM"), :>, data.dig("profile", "startM")
    assert_match %r{/maps/#{@map.id}\?.*panel=section}, data["editor_url"]
    assert_equal "get_section", AiAction.last.tool

    text, error = call_tool(@viewer, "get_section", { map_id: @map.id, line: [ [ centre.x + 0.1, centre.y ], [ centre.x + 0.1, centre.y + 0.001 ] ] })
    assert error
    assert text.present?
  end

  test "find_keypoints gives the keypoints of the valleys with their keylines" do
    synthetic_terrain(@map) { |dx, dy| 200 + dx.abs * 0.15 + (dy.positive? ? dy * 0.10 : dy * 0.02) }
    data, error = call_tool(@viewer, "find_keypoints", { map_id: @map.id })
    refute error
    keypoint = data["keypoints"].sole
    assert_operator keypoint["slope_above_pct"], :>, keypoint["slope_below_pct"]
    assert_equal "LineString", keypoint.dig("keyline", "geometry", "type")
    assert_equal "find_keypoints", AiAction.last.tool
  end

  test "trace_parallels gives the lines above and below a keyline" do
    centre = @map.boundary.centroid
    synthetic_terrain(@map) { |_dx, dy| 200 + dy * 0.1 }
    keyline = @map.features.create!(layer: "water", kind: "keyline", properties: { "role" => "keyline", "use" => "trees" },
      geometry: { "type" => "LineString", "coordinates" => [ [ centre.x - 0.0002, centre.y ], [ centre.x + 0.0002, centre.y ] ] })
    data, error = call_tool(@viewer, "trace_parallels", { map_id: @map.id, feature_id: keyline.id, spacing_m: 5, above: 1, below: 1 })
    refute error
    assert_equal %w[above below], data["lines"].map { |l| l["side"] }
    assert_equal "trace_parallels", AiAction.last.tool
  end

  test "get_storm_observations says what the person saw under the rain and what the relief makes of it" do
    centre = @map.boundary.centroid
    synthetic_terrain(@map) { |_dx, dy| 200 + dy * 0.1 }
    flow = @map.features.create!(layer: "water", kind: "storm_observation", notes: "Ruisselle depuis le chemin",
      properties: { "rain" => "storm", "muddy" => true, "observed_at" => "2026-02-03T14:20:00Z" },
      geometry: { "type" => "LineString", "coordinates" => [ [ centre.x, centre.y + 0.0001 ], [ centre.x, centre.y - 0.0001 ] ] })
    data, error = call_tool(@viewer, "get_storm_observations", { map_id: @map.id })
    refute error
    observation = data["observations"].sole
    assert_equal [ flow.id, "flows", "storm", true, "2026-02-03T14:20:00Z" ], observation.values_at("id", "water", "rain", "muddy", "observed_at")
    assert_includes %w[follows diverges], observation.dig("relief", "verdict")
    assert_equal "get_storm_observations", AiAction.last.tool
  end

  test "get_rain_harvest sizes the tank and downspouts of each roof" do
    roof = @map.features.create!(layer: "existing", kind: "building",
      geometry: { "type" => "Polygon", "coordinates" => [ [ [ 4.95, 50.3 ], [ 4.95028, 50.3 ], [ 4.95028, 50.3001 ], [ 4.95, 50.3001 ], [ 4.95, 50.3 ] ] ] })
    data, error = call_tool(@viewer, "get_rain_harvest", { map_id: @map.id })
    refute error
    found = data["roofs"].find { _1["id"] == roof.id }
    assert found["annual_liters"].positive?
    assert_operator found["tank_low_l"], :<, found["tank_high_l"]
    assert_equal "none", found["verdict"]
    assert data["rules"].present?
    assert_equal "get_rain_harvest", AiAction.last.tool
  end

  test "get_risks reads the panel's risks, power lines only for editors who ask" do
    pond = @map.features.create!(layer: "water", kind: "pond", name: "Mare du bas",
      geometry: { "type" => "Polygon", "coordinates" => [ [ [ 4.908, 50.341 ], [ 4.9081, 50.341 ], [ 4.9081, 50.3411 ], [ 4.908, 50.341 ] ] ] })
    @map.features.create!(layer: "networks", kind: "electric_line", properties: { "buried" => false, "height_m" => 4 },
      geometry: { "type" => "LineString", "coordinates" => [ [ 4.905, 50.341 ], [ 4.907, 50.341 ] ] })
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Frêne", properties: { "height_m" => 12 },
      geometry: { "type" => "Point", "coordinates" => [ 4.906, 50.34101 ] })
    data, error = call_tool(@viewer, "get_risks", { map_id: @map.id, include_networks: true })
    refute error
    found = data["items"].find { _1["key"] == "rain:#{pond.id}" }
    assert_equal [ "rain", "watch", [ pond.id ] ], found.values_at("kind", "severity", "feature_ids")
    assert_includes found["title"], "Mare du bas"
    assert_not data["networks_included"]
    assert_not data["items"].any? { _1["kind"] == "power_line" }
    assert_nil found["seen"]
    assert_equal data["items"].size, data["to_look_at"]

    @map.risk_checks.create!(key: "rain:#{pond.id}", severity: "watch", feature_ids: [ pond.id ], user: @map.owner)

    data, = call_tool(@owner, "get_risks", { map_id: @map.id, include_networks: true })
    assert data["networks_included"]
    assert_equal "high", data["items"].find { _1["kind"] == "power_line" }["severity"]
    assert_equal @map.owner.display_name, data["items"].find { _1["key"] == "rain:#{pond.id}" }["seen"]["by"]
    assert_equal "get_risks", AiAction.last.tool
  end

  test "flag_risk writes the risk in the map's discussion, signed by the person" do
    pond = @map.features.create!(layer: "water", kind: "pond", name: "Mare",
      geometry: { "type" => "Polygon", "coordinates" => [ [ [ 4.908, 50.341 ], [ 4.9081, 50.341 ], [ 4.9081, 50.3411 ], [ 4.908, 50.341 ] ] ] })
    data, error = call_tool(@owner, "flag_risk", { map_id: @map.id, kind: "rain", title: "La mare débordera vers le chemin",
      why: "Pas de déversoir, le point bas est au nord.", todo: "Aller voir le point bas après la prochaine averse.",
      feature_ids: [ pond.id, 999_999 ], point: [ 4.908, 50.341 ] })
    refute error
    comment = Comment.find(data["message_id"])
    assert comment.chat?
    assert_equal users(:michael), comment.author
    assert_equal [ pond.id ], comment.feature_ids
    assert_equal [ 4.908, 50.341 ], comment.lnglat
    assert_match(/Risque \(Grosses pluies\)/, comment.body)
    assert_match(/Que faire/, comment.body)

    _, error = call_tool(@stranger, "flag_risk", { map_id: @map.id, kind: "rain", title: "Test", why: "Test" })
    assert error
  end

  test "get_element_functions gives what each element does and which functions only one serves" do
    @map.features.create!(layer: "structures", kind: "compost", geometry: { type: "Point", coordinates: [ 4.9051, 50.3401 ] })
    data, error = call_tool(@viewer, "get_element_functions", { map_id: @map.id })
    refute error
    compost = data["entries"].find { |e| e["kind"] == "compost" }
    assert_equal %w[fertility], compost["functions"]
    assert_includes data["unmet_needs"].map { |n| n["resource"] }, "organic_matter"
    assert_equal "fragile", data["balance"].find { |b| b["function"] == "fertility" }["status"]
    assert_equal "get_element_functions", AiAction.last.tool
  end

  test "get_guild gives the layers held around a plant, those missing with species of the catalogue and their source" do
    apple = @map.features.create!(layer: "plants", kind: "plant", geometry: { type: "Point", coordinates: [ 4.9051, 50.3401 ] }, properties: { "species_id" => plant_species(:apple).id })
    patch = @map.features.create!(layer: "plants", kind: "patch", geometry: { type: "Polygon", coordinates: [ [ [ 4.9051, 50.3401 ], [ 4.90513, 50.3401 ], [ 4.90513, 50.34012 ], [ 4.9051, 50.34012 ], [ 4.9051, 50.3401 ] ] ] })
    patch.patch_items.create!(species: plant_species(:strawberry))
    data, error = call_tool(@viewer, "get_guild", { map_id: @map.id, feature_id: apple.id })
    refute error
    assert_equal [ [ apple.id ], [ patch.id ] ], [ data["plants"], data["patches"] ].map { |list| list.map { _1["id"] } }
    assert_equal %w[tree ground], data["filled"]
    missing = data["missing"].index_by { _1["role"] }
    assert_equal %w[nitrogen shrub herb climber], missing.keys
    alder = missing["nitrogen"]["offers"].find { _1["species_id"] == plant_species(:alder).id }
    assert_match(/azote/i, alder["why"])
    assert alder.key?("source")
    assert_empty missing["climber"]["offers"], "no climber in the catalogue: none is made up"
    assert_operator data["bare_soil"]["0"], :>, data["bare_soil"]["15"]
    assert_match(/lumière n'est pas jugée/, data["note"])

    message, error = call_tool(@viewer, "get_guild", { map_id: @map.id, lng: 4.8, lat: 50.3 })
    assert error
    assert_match(/Aucune plante/, message)
    _, error = call_tool(@viewer, "get_guild", { map_id: @map.id })
    assert error
    _, error = call_tool(@stranger, "get_guild", { map_id: @map.id, feature_id: apple.id })
    assert error
  end

  test "get_season_signs gives the season signs, their days per year and the seasons not yet observed" do
    travel_to Time.utc(2026, 10, 19, 12) do
      centre = @map.boundary.centroid
      at = { "type" => "Point", "coordinates" => [ centre.x, centre.y ] }
      frost = @map.features.create!(layer: "notes", kind: "season_sign", name: "Premier gel", notes: "Givre sur le bas de la prairie",
        properties: { "sign" => "first_frost", "observed_at" => "2026-10-12T07:00:00Z" }, geometry: at)
      @map.features.create!(layer: "notes", kind: "season_sign", properties: { "sign" => "first_frost", "observed_at" => "2025-10-10T07:00:00Z" }, geometry: at)
      @map.features.create!(layer: "notes", kind: "season_sign", properties: { "sign" => "nest", "observed_at" => "2026-04-20T09:00:00Z" }, geometry: at)
      @map.features.create!(layer: "notes", kind: "note_point", properties: { "visit" => SecureRandom.uuid, "taken_at" => "2026-02-03T10:00:00Z" }, geometry: at)

      data, error = call_tool(@viewer, "get_season_signs", { map_id: @map.id })
      refute error
      assert_equal [ frost.id, "first_frost", "2026-10-12T07:00:00Z", "Givre sur le bas de la prairie" ], data["signs"].first.values_at("id", "sign", "observed_at", "notes")
      frosts = data["by_sign"].find { |line| line["sign"] == "first_frost" }
      assert_equal [ { "year" => 2025, "first" => "2025-10-10", "last" => "2025-10-10", "count" => 1 }, { "year" => 2026, "first" => "2026-10-12", "last" => "2026-10-12", "count" => 1 } ], frosts["years"]
      assert_equal({ "winter" => 1, "spring" => 1, "summer" => 0, "autumn" => 1 }, data.dig("year", "seasons"))
      assert_equal [ "summer" ], data.dig("year", "missing")
      assert_equal "get_season_signs", AiAction.last.tool

      data, error = call_tool(@viewer, "get_map", { map_id: @map.id })
      refute error
      assert_equal [ "summer" ], data.dig("observation_year", "missing")
    end
  end

  test "plant tools search the catalogue and give a species with its provenance" do
    walnut = PlantSpecies.create!(latin_name: "Juglans regia", plant_type: "tree", height_max_m: 25)
    walnut.replace_common_names!([ "Noyer commun" ])
    walnut.record_provenance!(%w[height_max_m], source: "pfaf", status: "sourced")

    data, error = call_tool(@owner, "search_plants", { query: "noyer" })
    refute error
    assert_equal "Juglans regia", data["results"].sole["latinName"]

    data, error = call_tool(@owner, "get_plant", { plant_id: walnut.id })
    refute error
    assert_equal "Juglans regia", data["latinName"]
    assert_equal "pfaf", data.dig("provenance", "heightMaxM", "source")
    assert_equal "Semisto", data.dig("contributors", "added_by")

    _text, error = call_tool(@owner, "get_plant", { plant_id: walnut.id + 1000 })
    assert error
  end

  test "propose_features creates drafts with their rationale, and reports invalid ones" do
    make_editor(@map, users(:bob))
    features = [
      { layer: "plants", kind: "fruit_tree", name: "Pommier", rationale: "Plein sud, sol profond, objectif fruitier.", geometry: point(lng: 4.906, lat: 50.341), properties: { species: "Malus domestica" } },
      { layer: "water", kind: "swale", rationale: "Suivre la courbe de niveau pour infiltrer.", geometry: { type: "LineString", coordinates: [ [ 4.905, 50.3415 ], [ 4.908, 50.3416 ] ] } },
      { layer: "structures", kind: "shed", rationale: "Trop loin du terrain, refusé.", geometry: point(lng: 4.95, lat: 50.36) },
      { layer: "plants", kind: "hedge", rationale: "Polygone croisé : invalide.", geometry: { type: "Polygon", coordinates: [ [ [ 4.905, 50.340 ], [ 4.906, 50.341 ], [ 4.906, 50.340 ], [ 4.905, 50.341 ], [ 4.905, 50.340 ] ] ] } }
    ]
    data, error = call_tool(@stranger, "propose_features", { map_id: @map.id, summary: "Verger et baissière", features: })
    refute error, data
    assert_equal [ 0, 1 ], data["created"].map { |c| c["index"] }
    assert_equal [ 2, 3 ], data["rejected"].map { |r| r["index"] }
    assert_match(/hors du terrain/, data["rejected"][0]["error"])
    assert_match(/invalide/, data["rejected"][1]["error"])
    assert_equal 2, data["pending_drafts"]

    tree = MapFeature.find(data["created"][0]["id"])
    assert_equal [ "draft", "ai", "Plein sud, sol profond, objectif fruitier." ], [ tree.status, tree.source, tree.rationale ]
    assert_equal "Malus domestica", tree.properties["species"]
    assert_equal users(:bob), tree.created_by

    action = AiAction.last
    assert_equal [ "propose_features", "ok", @map ], [ action.tool, action.status, action.map ]
    assert_equal "Verger et baissière", action.arguments["summary"]
    assert_equal({ "plants" => 2, "water" => 1, "structures" => 1 }, action.arguments["layers"])
    assert_equal data["created"].map { |c| c["id"] }, action.result["feature_ids"]
    assert_nil action.arguments["features"].try(:first), "geometries are not copied in the journal"
  end

  test "propose_features links each draft to the photos it was read from, and a rejected draft lets them go" do
    make_editor(@map, users(:bob))
    gate = create_photo(salt: "portail", location: MapPhoto.point_from(4.906, 50.341))
    burrow = create_photo(salt: "terrier", location: MapPhoto.point_from(4.9062, 50.3411))
    other_map = create_photo(map: Map.create!(name: "Ailleurs", owner: users(:bob), region: regions(:wallonia)), salt: "ailleurs")
    features = [
      { layer: "access", kind: "gate", rationale: "Portail en bois vu sur la photo, à l'entrée nord.", geometry: point(lng: 4.906, lat: 50.341), photo_ids: [ gate.id ] },
      { layer: "notes", kind: "note", name: "Terrier", rationale: "Entrée de terrier de blaireau sur la photo.", geometry: point(lng: 4.9062, lat: 50.3411), photo_ids: [ burrow.id ] },
      { layer: "access", kind: "gate", rationale: "Le même portail, proposé deux fois.", geometry: point(lng: 4.906, lat: 50.341), photo_ids: [ gate.id ] },
      { layer: "notes", kind: "note", rationale: "Une photo d'une autre carte.", geometry: point(lng: 4.906, lat: 50.341), photo_ids: [ other_map.id ] }
    ]
    data, error = call_tool(@stranger, "propose_features", { map_id: @map.id, features: })
    refute error, data
    assert_equal [ 0, 1 ], data["created"].map { |c| c["index"] }
    assert_match(/déjà reliée/, data["rejected"][0]["error"])
    assert_match(/introuvable/, data["rejected"][1]["error"])

    gate_draft, burrow_draft = data["created"].map { |c| MapFeature.find(c["id"]) }
    assert_equal gate_draft.id, gate.reload.map_feature_id
    assert_equal burrow_draft.id, burrow.reload.map_feature_id
    assert_nil other_map.reload.map_feature_id

    gate_draft.update!(status: "active")
    burrow_draft.update!(status: "rejected")
    assert_equal gate_draft.id, gate.reload.map_feature_id, "an accepted element keeps its photo"
    assert_nil burrow.reload.map_feature_id, "a rejected draft gives its photo back to the library"
  end

  test "propose_features reports an element the library refuses instead of failing" do
    make_editor(@map, users(:bob))
    line = { type: "LineString", coordinates: [ [ 4.905, 50.3405 ], [ 4.907, 50.3406 ] ] }
    features = [
      { layer: "plants", kind: "hedge", rationale: "Haie brise-vent au nord du verger.", geometry: line },
      { layer: "structures", kind: "hedge", rationale: "Haie au polygone : se dessine en ligne.", geometry: { type: "Polygon", coordinates: [ [ [ 4.905, 50.340 ], [ 4.906, 50.340 ], [ 4.906, 50.341 ], [ 4.905, 50.341 ], [ 4.905, 50.340 ] ] ] } },
      { layer: "structures", kind: "hedge", rationale: "Haie champêtre en deux rangs.", geometry: line, properties: { rows: "deux" } },
      { layer: "structures", kind: "hedge", rationale: "Haie champêtre en deux rangs.", geometry: line, properties: { rows: 2 } }
    ]
    data, error = call_tool(@stranger, "propose_features", { map_id: @map.id, features: })
    refute error, data
    assert_equal [ 3 ], data["created"].map { |c| c["index"] }
    assert_equal [ 0, 1, 2 ], data["rejected"].map { |r| r["index"] }
    assert_match(/couche « Structures »/i, data["rejected"][0]["error"])
    assert_match(/ligne/, data["rejected"][1]["error"])
    assert_equal "structures", MapFeature.find(data["created"].sole["id"]).layer

    data, error = call_tool(@stranger, "propose_features", { map_id: @map.id, features: features.first(1) })
    assert error
    assert_match(/Structures/i, data)
    assert_equal "error", AiAction.last.status
    refute_equal "internal_error", AiAction.last.error_message
  end

  test "propose_features drafts a season sign the person told, kept out of the year until accepted" do
    make_editor(@map, users(:bob))
    sign = { layer: "notes", kind: "season_sign", name: "Premier gel", rationale: "Michael l'a vu hier matin au bas de la prairie.",
             properties: { sign: "first_frost", observed_at: "2026-10-18T07:00:00Z" }, geometry: point(lng: 4.905, lat: 50.3405) }
    data, error = call_tool(@stranger, "propose_features", { map_id: @map.id, features: [ sign ] })
    refute error, data
    feature = MapFeature.find(data["created"].sole["id"])
    assert_equal [ "draft", "first_frost", Time.utc(2026, 10, 18, 7) ], [ feature.status, feature.properties["sign"], feature.observed_at ]
    assert_empty @map.features.active.where(kind: "season_sign")
  end

  test "propose_features keeps the day a season sign was seen, even given as a day alone" do
    make_editor(@map, users(:bob))
    signs = [ "2025-01-12", "12/01/2025" ].map do |day|
      { layer: "notes", kind: "season_sign", name: "La neige fond d'abord ici", rationale: "Noté le 12 janvier 2025.",
        properties: { sign: "snow_melts_first", observed_at: day }, geometry: point(lng: 4.905, lat: 50.3405) }
    end
    data, error = call_tool(@stranger, "propose_features", { map_id: @map.id, features: signs })
    refute error, data
    days = data["created"].map { MapFeature.find(_1["id"]).observed_at }
    assert_equal [ Time.utc(2025, 1, 12, 8) ] * 2, days
  end

  test "propose_features drafts a named zone in its colour" do
    make_editor(@map, users(:bob))
    zone = { layer: "drawings", kind: "zone", name: "Forêt-jardin en strates hautes", color: "#7FA650", rationale: "Plein sud, à l'abri de la haie.",
             geometry: { type: "Polygon", coordinates: [ [ [ 4.905, 50.340 ], [ 4.906, 50.340 ], [ 4.906, 50.341 ], [ 4.905, 50.341 ], [ 4.905, 50.340 ] ] ] } }
    data, error = call_tool(@stranger, "propose_features", { map_id: @map.id, features: [ zone ] })
    refute error, data
    feature = MapFeature.find(data["created"].sole["id"])
    assert_equal [ "zone", "Forêt-jardin en strates hautes", { "color" => "#7fa650" } ], [ feature.kind, feature.name, feature.style ]

    _text, error = call_tool(@stranger, "propose_features", { map_id: @map.id, features: [ zone.merge(color: "vert") ] })
    assert error, "a colour is a hexadecimal code"
  end

  test "tags: listed by get_map, filtered by list_features, proposed with drafts" do
    make_editor(@map, users(:bob))
    @pipe.update!(tags: [ "Phase 1" ])
    shed = @map.features.create!(layer: "notes", kind: "note", geometry: point(lng: 4.906, lat: 50.341), tags: [ "phase 1", "Abri" ])

    data, = call_tool(@viewer, "get_map", { map_id: @map.id })
    assert_equal({ "Abri" => 1, "phase 1" => 1 }, data["tags"], "networks are hidden from viewers, their tags too")
    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_equal 2, data["tags"].values_at("Phase 1", "phase 1").compact.sole

    data, = call_tool(@viewer, "list_features", { map_id: @map.id, tag: "PHASE 1" })
    assert_equal [ shed.id ], data["features"].map { |f| f["id"] }
    assert_equal [ "phase 1", "Abri" ], data["features"].sole.dig("properties", "tags")

    feature = { layer: "plants", kind: "fruit_tree", rationale: "Plein sud, sol profond.", geometry: point(lng: 4.906, lat: 50.341) }
    data, error = call_tool(@stranger, "propose_features", { map_id: @map.id, features: [ feature.merge(tags: [ "Phase 1 ", "  " ]) ] })
    refute error, data
    assert_equal [ "Phase 1" ], MapFeature.find(data["created"].sole["id"]).tags
    _text, error = call_tool(@stranger, "propose_features", { map_id: @map.id, features: [ feature.merge(tags: [ "x" * 41 ]) ] })
    assert error, "tags longer than 40 characters are refused"
  end

  test "propose_features needs the drafts scope, an editor role and the owner's plan" do
    feature = { layer: "plants", kind: "tree", rationale: "Une bonne raison d'être là.", geometry: point(lng: 4.906, lat: 50.341) }

    text, error = call_tool(@viewer, "propose_features", { map_id: @map.id, features: [ feature ] })
    assert error
    assert_match(/propriétaire et les éditeurs/, text)

    read_only = personal_token(users(:michael), access: "read")
    text, error = call_tool(read_only, "propose_features", { map_id: @map.id, features: [ feature ] })
    assert error
    assert_match(/lecture/, text)

    with_billing do
      text, error = call_tool(@owner, "propose_features", { map_id: @map.id, features: [ feature ] })
      assert error
      assert_match(/forfait/, text)
    end

    _, error = call_tool(@owner, "propose_features", { map_id: @map.id, features: [ feature.merge(layer: "networks") ] })
    assert error, "networks cannot be proposed"
    _, error = call_tool(@owner, "propose_features", { map_id: @map.id, features: [ feature.except(:rationale) ] })
    assert error, "rationale is required"
    assert_equal 0, @map.features.drafts.count

    @map.update!(boundary: nil)
    text, error = call_tool(@owner, "propose_features", { map_id: @map.id, features: [ feature ] })
    assert error
    assert_match(/contour/, text)
  end

  test "a free owner on trial gets drafts, and Claude is told until when" do
    with_billing do
      trial = personal_token(users(:michael))   # first connection with drafts: the trial starts
      data, error = call_tool(trial, "get_map", { map_id: @map.id })
      refute error
      assert data.dig("permissions", "propose_drafts")
      assert data.dig("permissions", "drafts_trial_ends_at")
      assert_match(/essaie les brouillons/, data.dig("permissions", "drafts_trial_note"))

      travel 15.days do
        data, = call_tool(trial, "get_map", { map_id: @map.id })
        refute data.dig("permissions", "propose_drafts")
        assert_nil data.dig("permissions", "drafts_trial_ends_at")
      end
    end
  end

  test "propose_features caps the batch size" do
    feature = { layer: "plants", kind: "tree", rationale: "Une bonne raison d'être là.", geometry: point(lng: 4.906, lat: 50.341) }
    text, error = call_tool(@owner, "propose_features", { map_id: @map.id, features: [ feature ] * 201 })
    assert error
    assert_match(/Invalid arguments/, text)
  end

  test "propose_palette brings a list of plants into the palette as drafts" do
    @map.palette_items.create!(species: plant_species(:alder))
    plants = [
      { name: "Pommier", target_count: 6, rationale: "Ligne 2 du tableur de l'utilisateur." },
      { species_id: plant_species(:comfrey).id, role: "support", rationale: "Ligne 3 du tableur de l'utilisateur." },
      { name: plant_species(:alder).latin_name, rationale: "Ligne 4 du tableur de l'utilisateur." },
      { name: "Plante imaginaire", rationale: "Ligne 5 du tableur de l'utilisateur." },
      { name: "Pommier", rationale: "Ligne 6, en double dans le tableur." }
    ]
    data, error = call_tool(@owner, "propose_palette", { map_id: @map.id, summary: "Mon tableur de plantes", plants: })
    refute error, data
    assert_equal [ 0, 1 ], data["created"].map { |c| c["index"] }
    assert_equal [ 2, 3, 4 ], data["rejected"].map { |r| r["index"] }
    assert_match(/déjà dans la palette/, data["rejected"][0]["error"])
    assert_match(/search_plants/, data["rejected"][1]["error"])
    assert_equal 2, data["pending_palette_drafts"]

    apple = PaletteItem.find(data["created"][0]["id"])
    assert_equal [ "draft", "ai", 6, plant_species(:apple) ], [ apple.status, apple.source, apple.target_count, apple.species ]
    assert_equal [ plant_species(:alder) ], @map.palette_items.map(&:species), "drafts stay out of the palette"
    assert_equal({ "created" => 2, "rejected" => 3 }, AiAction.last.result)

    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_equal [ plant_species(:alder).id ], data["palette"].map { |p| p["species_id"] }
    assert_equal 2, data["palette_drafts_pending"]

    text, error = call_tool(@viewer, "propose_palette", { map_id: @map.id, plants: plants.first(1) })
    assert error
    assert_match(/propriétaire et les éditeurs/, text)
    _, error = call_tool(@owner, "propose_palette", { map_id: @map.id, plants: [ { name: "Pommier" } ] })
    assert error, "rationale is required"
  end

  test "propose_palette names a cultivar: the catalogue's, or a new one created when a human accepts it" do
    plants = [
      { species_id: plant_species(:apple).id, variety_name: "belle-de-boskoop", rationale: "Ligne 2 du tableur." },
      { species_id: plant_species(:apple).id, variety_name: "'Belle fleur double'", rationale: "Ligne 3 du tableur." },
      { species_id: plant_species(:apple).id, variety_name: "Belle fleur double", rationale: "Ligne 4, en double." }
    ]
    assert_no_difference "PlantVariety.count" do
      data, error = call_tool(@owner, "propose_palette", { map_id: @map.id, plants: })
      refute error, data
      assert_equal [ 0, 1 ], data["created"].map { |c| c["index"] }
      assert_equal plant_varieties(:boskoop).id, data["created"][0]["variety_id"]
      assert data["created"][1]["new_variety"]
      assert_equal [ 2 ], data["rejected"].map { |r| r["index"] }
    end

    draft = PaletteItem.find_by!(map: @map, variety_name: "Belle fleur double")
    assert_nil draft.variety
    assert draft.as_json[:newVariety]
    assert_equal "Malus domestica 'Belle fleur double'", draft.latin_name

    assert_difference "PlantVariety.count", 1 do
      draft.activate!
    end
    draft.reload
    assert_equal [ "active", nil, "Belle fleur double" ], [ draft.status, draft.variety_name, draft.variety.name ]
  end

  test "get_project_sheet gives every question, its allowed answers in French and the current answers" do
    @map.update!(project: { "budget" => { "initial" => "under_500" } })
    data, error = call_tool(@viewer, "get_project_sheet", { map_id: @map.id })
    refute error, data
    assert_equal ProjectSheet::SECTIONS.keys, data["sections"].map { |s| s["key"] }
    budget = data["sections"].find { |s| s["key"] == "budget" }
    initial = budget["fields"].find { |f| f["key"] == "initial" }
    assert_equal [ "enum", "under_500" ], initial.values_at("type", "value")
    assert_equal I18n.t("journey.project.sections.budget.fields.initial.options.under_500"), initial.dig("options", "under_500")
    people = data["sections"].first["fields"].find { |f| f["key"] == "people" }
    assert_equal %w[name role note], people["item"].map { |i| i["key"] }
    assert_equal 33, budget["percent"]
    assert_empty data["pending_drafts"]
    assert_equal({ "percent" => 3 }, AiAction.last.result)
  end

  test "personal data of the sheet never reaches an AI, nor can an AI write it" do
    @map.update!(project: { "who" => { "people" => [ { "name" => "Marie", "phone" => "0470 12 34 56", "email" => "marie@example.org" } ], "care" => "Allergie aux piqûres" } })
    sheet, = call_tool(@owner, "get_project_sheet", { map_id: @map.id })
    map, = call_tool(@owner, "get_map", { map_id: @map.id })
    [ sheet, map ].each do |data|
      refute_includes data.to_json, "0470"
      refute_includes data.to_json, "marie@example.org"
      refute_includes data.to_json, "piqûres"
    end
    assert_equal [ { "name" => "Marie" } ], map.dig("project", "who", "people")
    refute sheet["sections"].first["fields"].any? { _1["key"] == "care" }

    answers = [
      { section: "who", field: "care", value: "Asthme", rationale: "Dit pendant l'entretien." },
      { section: "who", field: "people", value: [ { name: "Marie", role: "lead", phone: "0499" } ], rationale: "Marie porte le projet." }
    ]
    data, error = call_tool(@owner, "propose_project_sheet", { map_id: @map.id, answers: })
    refute error, data
    assert_match(/donnée personnelle/, data["rejected"].first["error"])
    assert_equal [ { "name" => "Marie", "role" => "lead" } ], @map.project_sheet_drafts.find_by(field: "people").value, "a phone an AI proposes is dropped"
  end

  test "the team's notes on the sheet go to the team only, never to a guest of the map" do
    owner = users(:michael)
    owner.update!(account_kind: "professional")
    ProjectSheetNote.write!(@map, "budget", "Le voisin financera la haie", user: owner, lock_version: nil)

    data, error = call_tool(@owner, "get_project_sheet", { map_id: @map.id })
    refute error, data
    budget = data["sections"].find { |s| s["key"] == "budget" }
    assert_equal [ "Le voisin financera la haie", owner.display_name ], budget["team_note"].values_at("body", "updated_by")
    assert data["team_notes_shown"]
    assert_includes data["note"], "team_note"
    map, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_equal [ "budget" ], map.dig("project_team_notes", "sections")

    data, = call_tool(@viewer, "get_project_sheet", { map_id: @map.id })
    assert_not data.to_json.include?("voisin financera"), "a viewer, maybe the client"
    assert_nil data["team_notes_shown"]
    map, = call_tool(@viewer, "get_map", { map_id: @map.id })
    assert_nil map["project_team_notes"]
  end

  test "propose_project_sheet turns what the person said into answers waiting on the sheet" do
    @map.update!(project: { "budget" => { "initial" => "under_500" }, "time" => { "hours_per_week" => 4 } })
    answers = [
      { section: "ambitions", field: "goals", value: %w[food_autonomy biodiversity], rationale: "« On veut manger nos fruits et accueillir la vie »." },
      { section: "budget", field: "initial", value: "up_to_2000", rationale: "« On peut mettre jusqu'à 2 000 € au départ »." },
      { section: "time", field: "hours_per_week", value: 4, rationale: "« Quatre heures par semaine, le samedi »." },
      { section: "who", field: "people", value: [ { name: "Marie", role: "lead" } ], rationale: "Marie se présente comme la porteuse du projet." },
      { section: "budget", field: "initial", value: "under_500", rationale: "Doublon dans le même appel, à refuser." },
      { section: "uses", field: "presence", value: "every_minute", rationale: "Valeur hors de la liste des réponses." },
      { section: "uses", field: "size", value: "big", rationale: "Champ inconnu de la fiche projet." }
    ]
    data, error = call_tool(@owner, "propose_project_sheet", { map_id: @map.id, summary: "Entretien du 3 octobre", answers: })
    refute error, data
    assert_equal [ 0, 1, 3 ], data["created"].map { |c| c["index"] }
    assert_equal "under_500", data["created"][1]["replaces"], "an answer already given is flagged, never replaced silently"
    assert_equal [ 2 ], data["unchanged"].map { |u| u["index"] }
    assert_equal [ 4, 5, 6 ], data["rejected"].map { |r| r["index"] }
    assert_match(/déjà proposé/, data["rejected"][0]["error"])
    assert_match(/daily/, data["rejected"][1]["error"])
    assert_match(/champ inconnu/, data["rejected"][2]["error"])
    assert_match(/dis-le à la personne/, data["next_step"])
    assert_equal 3, data["pending_project_drafts"]
    assert_equal "under_500", @map.reload.project.dig("budget", "initial"), "the sheet waits for a human"
    assert_equal({ "created" => 3, "unchanged" => 1, "rejected" => 3 }, AiAction.last.result)

    # A new proposal for the same field replaces the pending one.
    call_tool(@owner, "propose_project_sheet", { map_id: @map.id, answers: [ { section: "budget", field: "initial", value: "up_to_5000", rationale: "« Finalement plutôt 5 000 € »." } ] })
    assert_equal [ "up_to_5000" ], @map.project_sheet_drafts.where(section: "budget").pluck(:value)

    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_equal 3, data["project_drafts_pending"]

    text, error = call_tool(@viewer, "propose_project_sheet", { map_id: @map.id, answers: answers.first(1) })
    assert error
    assert_match(/propriétaire et les éditeurs/, text)
    text, error = call_tool(@owner, "propose_project_sheet", { map_id: @map.id, answers: answers.last(2) })
    assert error
    assert_match(/Aucun brouillon/, text)
  end

  test "propose_project_sheet follows the owner's plan, like every AI draft" do
    with_billing do
      text, error = call_tool(@owner, "propose_project_sheet", { map_id: @map.id, answers: [
        { section: "budget", field: "initial", value: "up_to_2000", rationale: "« Jusqu'à 2 000 € au départ »." }
      ] })
      assert error
      assert_match(/forfait/, text)
    end
  end

  test "withdraw_draft removes AI drafts only" do
    draft = @map.features.create!(layer: "plants", kind: "tree", status: "draft", source: "ai", rationale: "x" * 12, geometry: point)
    accepted = @map.features.create!(layer: "plants", kind: "tree", status: "active", source: "ai", rationale: "x" * 12, geometry: point)
    data, error = call_tool(@owner, "withdraw_draft", { map_id: @map.id, feature_ids: [ draft.id, accepted.id ] })
    refute error
    assert_equal [ draft.id ], data["withdrawn"]
    assert_equal [ accepted.id ], data["not_found"]
    refute MapFeature.exists?(draft.id)

    _, error = call_tool(@viewer, "withdraw_draft", { map_id: @map.id, feature_ids: [ accepted.id ] })
    assert error
  end

  test "search_plants with a map: how each plant fits the terrain, and suggestions without a query" do
    regions(:wallonia).update!(settings: { "climate" => { "hardiness_zone" => 7 } })
    @map.features.create!(layer: "plants", kind: "patch", geometry: square(lng: 4.904, lat: 50.3395, size: 0.0002),
                          properties: { "exposure" => "shade" })

    data, error = call_tool(@owner, "search_plants", { query: "Malus", map_id: @map.id })
    refute error
    apple = data["results"].sole
    assert_equal "one_misfit", apple.dig("fit", "tier")
    assert_equal({ "key" => "exposure", "status" => "misfit", "site" => [ "shade" ], "verified" => false },
                 apple.dig("fit", "criteria").find { |c| c["key"] == "exposure" })
    assert_nil apple["excludedBy"]
    assert_equal "patches", data.dig("site", "signals", "exposure", "origin")

    data, = call_tool(@owner, "search_plants", { query: "Robinia", map_id: @map.id })
    assert_equal "invasive", data["results"].sole["excludedBy"]

    data, error = call_tool(@owner, "search_plants", { map_id: @map.id })
    refute error
    assert data["suggestions"].any?
    assert data["suggestions"].all? { |s| s["fit"] && s["reason"] }
    assert_equal 1, data.dig("excluded", "invasive")

    text, error = call_tool(@owner, "search_plants", {})
    assert error
    assert_match(/map_id/, text)
  end

  test "plant tools never show another person's species awaiting review" do
    species = PlantSpecies.create!(latin_name: "Salvia nemorosa", review_status: "proposed", proposed_by: users(:bob))
    data, = call_tool(@owner, "search_plants", { query: "nemorosa" })
    assert_empty data["results"]
    _text, error = call_tool(@owner, "get_plant", { plant_id: species.id })
    assert error
  end

  test "get_design_phases lists the phases put away and compares one with today, networks left out" do
    shape = { "type" => "Polygon", "coordinates" => [ [ [ 4.907, 50.341 ], [ 4.9072, 50.341 ], [ 4.9072, 50.3412 ], [ 4.907, 50.341 ] ] ] }
    pond = @map.features.create!(layer: "water", kind: "pond", name: "Mare du haut", geometry: shape, properties: { "planned" => true })
    phase = MapPhase.put_away!(@map, name: "Esquisse", notes: "Mare en haut", next_name: "Avant-projet")
    pond.trash!

    data, error = call_tool(@viewer, "get_design_phases", { map_id: @map.id })
    refute error
    assert_equal "Avant-projet", data["current"]
    assert_equal [ "Esquisse" ], data["phases"].map { _1["name"] }

    data, error = call_tool(@viewer, "get_design_phases", { map_id: @map.id, phase_id: phase.id })
    refute error
    ids = data.dig("phase", "features").map { _1["id"] }
    assert_includes ids, pond.id
    assert_not_includes ids, @pipe.id
    assert_nil data.dig("phase", "counts", "by_layer", "networks")
    assert_equal [ pond.id ], data.dig("compare", "removed")
    assert_equal "get_design_phases", AiAction.last.tool

    _text, error = call_tool(@viewer, "get_design_phases", { map_id: @map.id, phase_id: phase.id + 1000 })
    assert error

    data, error = call_tool(@viewer, "get_map", { map_id: @map.id })
    refute error
    assert_equal "Avant-projet", data.dig("design_phases", "current")
  end

  test "get_design_phases reads each designer's sketch kept with a phase" do
    shape = { "type" => "Polygon", "coordinates" => [ [ [ 4.907, 50.341 ], [ 4.9072, 50.341 ], [ 4.9072, 50.3412 ], [ 4.907, 50.341 ] ] ] }
    julie = @map.variants.create!(name: "Esquisse de Julie")
    mine = @map.variants.create!(name: "Esquisse de Michael")
    pond = @map.features.create!(layer: "water", kind: "pond", geometry: shape, properties: { "planned" => true }, variant: julie)
    stroke = @map.features.create!(layer: "notes", kind: "sketch", geometry: { "type" => "LineString", "coordinates" => [ [ 4.907, 50.341 ], [ 4.9072, 50.3412 ] ] }, variant: mine)
    phase = MapPhase.put_away!(@map, name: "Esquisses")

    data, error = call_tool(@viewer, "get_design_phases", { map_id: @map.id })
    refute error
    assert_equal [ "Esquisse de Julie", "Esquisse de Michael" ], data["phases"].first["variants"].map { _1["name"] }

    data, _error = call_tool(@viewer, "get_design_phases", { map_id: @map.id, phase_id: phase.id })
    ids = data.dig("phase", "features").map { _1["id"] }
    assert_includes ids, pond.id
    assert_not_includes ids, stroke.id

    data, _error = call_tool(@viewer, "get_design_phases", { map_id: @map.id, phase_id: phase.id, variant_id: mine.id })
    ids = data.dig("phase", "features").map { _1["id"] }
    assert_includes ids, stroke.id
    assert_not_includes ids, pond.id
    assert_equal mine.id, data.dig("phase", "variant_id")
  end

  test "get_master_plan numbers the project as the printed plan does, without the networks" do
    shape = { "type" => "Polygon", "coordinates" => [ [ [ 4.907, 50.341 ], [ 4.9072, 50.341 ], [ 4.9072, 50.3412 ], [ 4.907, 50.341 ] ] ] }
    pond = @map.features.create!(layer: "water", kind: "pond", name: "Mare du haut", geometry: shape, properties: { "planned" => true })
    data, error = call_tool(@viewer, "get_master_plan", { map_id: @map.id })
    refute error
    items = data["themes"].flat_map { _1["items"] }
    assert_includes items.map { _1["id"] }, pond.id
    assert_not_includes items.map { _1["id"] }, @pipe.id
    assert_match "export=master_plan", data["export_url"]
  end

  test "get_master_plan reads a variant's plan, and refuses one from another map" do
    variant = @map.variants.create!(name: "Proposition 2")
    shape = { "type" => "Polygon", "coordinates" => [ [ [ 4.907, 50.341 ], [ 4.9072, 50.341 ], [ 4.9072, 50.3412 ], [ 4.907, 50.341 ] ] ] }
    own = @map.features.create!(layer: "water", kind: "pond", name: "Mare de la proposition", geometry: shape, properties: { "planned" => true }, variant:)
    data, error = call_tool(@viewer, "get_master_plan", { map_id: @map.id, variant_id: variant.id })
    refute error
    assert_includes data["themes"].flat_map { _1["items"] }.map { _1["id"] }, own.id
    _, error = call_tool(@viewer, "get_master_plan", { map_id: @map.id, variant_id: 999_999 })
    assert error
  end
end

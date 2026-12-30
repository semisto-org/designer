require "test_helper"
require_relative "../../test_helpers/gbif_test_helper"
require_relative "../../test_helpers/plant_review_test_helper"

class CatalogueReviews::SourcesControllerTest < ActionDispatch::IntegrationTest
  include GbifTestHelper
  include PlantReviewTestHelper

  setup do
    @cache, Rails.cache = Rails.cache, ActiveSupport::Cache::MemoryStore.new
    @species = proposed_species("Ocimum kilimandscharicum", names: [ "Basilic perpétuel" ])
    users(:bob).update!(catalogue_reviewer: true)
    sign_in_as users(:bob)
  end

  teardown { Rails.cache = @cache }

  test "GBIF checks the name and gives the common names in both languages" do
    stub_gbif("Ocimum kilimandscharicum" => gbif_accepted("Ocimum kilimandscharicum", key: 8344835))
    stub_gbif_common_names(8344835, [ [ "Basilic camphré", "fra", "Catalogue of Life" ], [ "basilic perpétuel", "fra", "Wikidata" ],
                                      [ "Kamferbasilicum", "nld", "Wikidata" ], [ "Kampferbasilikum", "deu", "Wikidata" ] ])
    post gbif_catalogue_review_path(@species), as: :json
    body = response.parsed_body
    assert_equal [ "accepted", false, 8344835 ], [ body.dig("naming", "status"), body["doubtfulName"], body["gbifKey"] ]
    assert_equal [ [ "common_names", "ok" ], [ "common_names_nl", "decide" ] ], body["fields"].map { _1.values_at("field", "state") }
    assert_equal [ "Basilic camphré", "basilic perpétuel", "Kamferbasilicum" ].sort, body["names"].map { _1["name"] }.sort
    assert_equal [ 8344835, "Lamiaceae" ], [ @species.reload.gbif_key, @species.family ]
  end

  test "an outdated name gets no key, and an unreachable GBIF says so" do
    stub_request(:get, GbifTestHelper::MATCH).to_return(status: 503)
    post gbif_catalogue_review_path(@species), as: :json
    assert_equal({ "unavailable" => true }, response.parsed_body)

    stub_gbif("Ocimum kilimandscharicum" => gbif_synonym("Ocimum kilimandscharicum", "Ocimum americanum", accepted_key: 77))
    stub_gbif_common_names(77, [])
    post gbif_catalogue_review_path(@species), as: :json
    assert_equal [ "synonym", "Ocimum americanum" ], response.parsed_body["naming"].values_at("status", "suggestedName")
    assert_nil @species.reload.gbif_key
  end

  test "the Wikipédia article comes section by section" do
    extract = "Ocimum kilimandscharicum is a basil. #{'It smells of camphor. ' * 12}\n== Description ==\nIt grows to 1 m.\nIt flowers in July.\n== In popular culture ==\nNothing."
    stub_request(:get, %r{\Ahttps://en\.wikipedia\.org/w/api\.php}).to_return(status: 200, body: { query: { pages: { "1" => { title: "Ocimum kilimandscharicum", extract: } } } }.to_json)
    stub_request(:get, %r{\Ahttps://fr\.wikipedia\.org/w/api\.php}).to_return(status: 200, body: { query: { pages: { "-1" => { missing: "" } } } }.to_json)
    get page_catalogue_review_path(@species, page: "wikipedia_en")
    assert_equal [ nil, "Description" ], response.parsed_body["sections"].map { _1["heading"] }
    assert_equal [ "It grows to 1 m.", "It flowers in July." ], response.parsed_body["sections"].last["paragraphs"]
    get page_catalogue_review_path(@species, page: "wikipedia_fr")
    assert_equal({ "missing" => true }, response.parsed_body)
    get page_catalogue_review_path(@species, page: "pfaf")
    assert_response :not_found
  end

  test "a misspelt name is looked up under the one GBIF gives" do
    stub_gbif("Ocimum kilimandscharicum" => gbif_synonym("Ocimum kilimandscharicum", "Ocimum americanum", accepted_key: 77))
    stub_gbif_common_names(77, [])
    post gbif_catalogue_review_path(@species), as: :json
    wiki = %r{\Ahttps://en\.wikipedia\.org/w/api\.php}
    stub_request(:get, wiki).to_return(status: 200, body: { query: { pages: { "-1" => { missing: "" } } } }.to_json)
    stub_request(:get, wiki).with(query: hash_including("titles" => "Ocimum americanum"))
      .to_return(status: 200, body: { query: { pages: { "1" => { title: "Ocimum americanum", extract: "It smells of camphor. " * 12 } } } }.to_json)
    get page_catalogue_review_path(@species, page: "wikipedia_en")
    assert_equal "Ocimum americanum", response.parsed_body["title"]
  end

  test "the values of the species it may duplicate, and photos that do not answer" do
    get compare_catalogue_review_path(@species, with: plant_species(:comfrey).id)
    assert_equal plant_species(:comfrey).latin_name, response.parsed_body["latinName"]
    assert response.parsed_body["values"].key?("height_max_m")
    get compare_catalogue_review_path(@species, with: proposed_species("Salvia alba").id)
    assert_response :not_found

    stub_request(:get, %r{\Ahttps://api\.inaturalist\.org}).to_return(status: 500)
    get photos_catalogue_review_path(@species)
    assert_equal({ "unavailable" => true, "photos" => [] }, response.parsed_body)
  end
end

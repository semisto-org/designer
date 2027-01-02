require "test_helper"

class PagesControllerTest < ActionDispatch::IntegrationTest
  PAGES = {
    "/carnets-ouverts" => "pages/gallery",
    "/mission-drone" => "pages/drone",
    "/open-source" => "pages/open_source",
    "/ecoconception" => "pages/ecoconception",
    "/plant-database" => "pages/plants",
    "/nl/plant-database" => "pages/plants",
    "/confidentialite" => "pages/privacy",
    "/conditions" => "pages/terms"
  }.freeze

  def inertia_page(path)
    get path, headers: inertia_headers
    assert_response :success
    response.parsed_body
  end

  test "home renders for visitors, in full on the server" do
    get "/"
    assert_response :success
    assert_select "h1", /jardin-forêt/
    assert_select "form.door input[name]"
    assert_select "[data-page]", false, "no application to download"
  end

  test "signed-in users are sent to their maps from the home page" do
    sign_in_as users(:michael)
    get "/"
    assert_redirected_to maps_path
  end

  test "every public page renders without signing in" do
    PAGES.each do |path, component|
      assert_equal component, inertia_page(path)["component"], path
    end
  end

  test "public pages stay readable for signed-in users" do
    sign_in_as users(:michael)
    PAGES.each_key { |path| inertia_page(path) }
  end

  test "the legal texts are in the HTML for readers without JavaScript" do
    get "/confidentialite"
    assert_response :success
    assert_select "#prerendered h1", "Politique de confidentialité"
    assert_select "#prerendered h2", /Ce que nous recevons de Google/
    assert_select "#prerendered", /Limited Use/
    assert_select "#prerendered", /#{Regexp.escape(Billing.contact_email)}/

    get "/conditions"
    assert_select "#prerendered h1", "Conditions d'utilisation"
    assert_select "#prerendered li", /79 € TTC/

    get "/open-source"
    assert_select "#prerendered", false
  end

  test "React pages carry server-side meta tags: title, description, canonical and Open Graph" do
    by_key = inertia_page("/mission-drone").dig("props", "_inertia_meta").index_by { |tag| tag["headKey"] }
    title = I18n.t("site.seo.drone.title", locale: :fr)
    assert_equal "#{title} · Semisto Terranova", by_key.dig("title", "innerContent")
    assert_equal "http://www.example.com/mission-drone", by_key.dig("canonical", "href")
    assert_equal title, by_key.dig("og:title", "content")
    assert_equal "http://www.example.com/og-image.png", by_key.dig("og:image", "content")
  end

  test "the terms quote the launch offer prices, whatever the date" do
    travel_to Time.find_zone("Europe/Brussels").local(2027, 2, 1) do
      get "/conditions"
      assert_includes response.body, "441 € pour Pro et 1 161 € pour Team"
    end
  end

  test "the legal pages get the contact address" do
    %w[/confidentialite /conditions].each do |path|
      assert_equal Billing.contact_email, inertia_page(path).dig("props", "contactEmail"), path
    end
  end

  test "the sitemap lists the public pages and every help article" do
    get "/sitemap.xml"
    assert_response :success
    assert_equal "application/xml", response.media_type
    assert_includes response.body, "<loc>http://www.example.com/tarifs</loc>"
    assert_includes response.body, "<loc>http://www.example.com/help/#{HelpArticle.all.first.slug}</loc>"
    assert_not_includes response.body, "/billing"
    assert_includes response.body, "<loc>http://www.example.com/ecoconception</loc>"
  end

  test "the plant database page shows the real catalogue and welcomes visitors from plantes.semisto.org" do
    props = inertia_page("/plant-database?from=/Pommier-Malus-domestica-0123456789abcdef0123456789abcdef")["props"]
    assert_equal PlantSpecies.reviewed.count, props["speciesCount"]
    assert_equal PlantVocabulary::STRATA, props["strata"].keys
    assert_equal "Malus domestica", props.dig("arrival", "species", "latinName")
    assert_equal "Pommier", props.dig("arrival", "species", "name")
    assert_match %r{\A/plants/\d+-malus-domestica\z}, props.dig("arrival", "species", "path")
    assert_nil inertia_page("/plant-database")["props"]["arrival"]

    get "/sitemap.xml"
    assert_includes response.body, "<loc>http://www.example.com/plant-database</loc>"
    assert_includes response.body, "<loc>http://www.example.com/nl/plant-database</loc>"
  end

  test "the ecoconception page shows the latest measurements and says which commit runs" do
    EcoMeasurement.create!(screen: "home", environment: "production", url: "https://terranova.semisto.org/", dom_elements: 324,
      requests: 34, bytes: 2055 * 1024, measured_at: Time.current)
    with_source_commit("abc123") do
      assert_equal "C", inertia_page("/ecoconception").dig("props", "measurements", 0, "grade")
      get "/ecoconception.json"
      assert_equal "abc123", response.parsed_body["commit"]
    end
  end

  def with_source_commit(value)
    previous = ENV["SOURCE_COMMIT"]
    ENV["SOURCE_COMMIT"] = value
    yield
  ensure
    ENV["SOURCE_COMMIT"] = previous
  end

  test "the gallery page shows the notebooks Semisto chose" do
    assert_equal [], inertia_page("/carnets-ouverts").dig("props", "gallery")
    map = maps(:ahinvaux)
    publication = MapPublication.publish!(map, by: map.owner, title: "Les 4 Sources", options: { "in_gallery" => true })
    publication.choose_for_gallery!
    assert_equal [ publication.token ], inertia_page("/carnets-ouverts").dig("props", "gallery").map { |card| card["token"] }
  end
end

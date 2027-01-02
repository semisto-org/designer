require "test_helper"

# The public website's server-rendered pages (app/views/site), in both languages.
class MarketingPagesTest < ActionDispatch::IntegrationTest
  PAGES = %i[home features farms professionals municipalities about guides pricing].freeze

  def addresses
    pages = PAGES.flat_map { |page| SitePaths.all.fetch(page).values }
    pages + SiteGuide.slugs.flat_map { |slug| SitePaths.all.fetch(:guides).values.map { "#{_1}/#{slug}" } }
  end

  def json_ld = JSON.parse(css_select("script[type='application/ld+json']").first.text)["@graph"]
  def json_ld_of(type) = json_ld.find { _1["@type"] == type }

  test "every page has one h1, a title and a description search results show whole, and says what its pictures show" do
    addresses.each do |path|
      get path
      assert_response :success, path
      assert_select "h1", { count: 1 }, path
      assert_select "main", { count: 1 }, path
      title = css_select("title").text
      assert_operator title.length, :<=, 65, "#{path}: #{title}"
      description = css_select("meta[name=description]").first["content"]
      assert_includes 50..170, description.length, "#{path}: #{description}"
      assert_select "link[rel=canonical][href='http://www.example.com#{path}']", { count: 1 }, path
      assert_select "link[rel=alternate][hreflang]", { count: 3 }, path
      css_select("img").each { |img| assert_not_nil img["alt"], "#{path}: #{img["src"]}" }
      css_select("img").each { |img| assert img["width"].present? && img["height"].present?, "#{path}: #{img["src"]} has no size" }
      assert_no_match(/translation missing|Translation missing|%\{\w+\}|\[\[|site:/, response.body, path)
    end
  end

  test "titles and descriptions are all different" do
    seen = addresses.map { |path| get path; [ css_select("title").text, css_select("meta[name=description]").first["content"] ] }
    assert_equal seen.size, seen.map(&:first).uniq.size
    assert_equal seen.size, seen.map(&:last).uniq.size
  end

  test "links between public pages, guides, help articles and files lead somewhere, and anchors exist" do
    ids = Hash.new { |cache, path| cookies.delete("locale"); get path; cache[path] = [ response.status, css_select("[id]").map { _1["id"] } ] }
    links = addresses.flat_map do |path|
      get path
      css_select("a[href]").map { _1["href"] }.select { _1.start_with?("/", "#") }.map { |href| href.start_with?("#") ? "#{path}#{href}" : href }
    end
    links.uniq.each do |href|
      path, anchor = href.split("#")
      next if path.start_with?("/p/", "/session", "/billing", "/maps", "/request") || path.include?("?")
      if path.start_with?("/site/")
        assert Rails.root.join("public#{path}").exist?, href
      elsif path.start_with?("/help")
        slug = path.delete_prefix("/help").delete_prefix("/")
        assert slug.empty? || HelpArticle.all.any? { _1.slug == slug }, href
      elsif SitePaths.find(path) || path.include?("/guides/")
        status, anchors = ids[path]
        assert_equal 200, status, href
        assert_includes anchors, anchor, href if anchor
      else
        flunk "unknown link #{href}"
      end
    end
  end

  test "a page never mixes the two ways of addressing its reader" do
    formal = %w[/farms /municipalities] + SiteGuide.all.select(&:formal?).map(&:path)
    formal.each do |path|
      get path
      assert_no_match(/\b(ton|tes|toi|tu)\b/i, css_select("main").text.gsub(/« [^»]*»/, ""), path)
    end
  end

  test "an application link to a marketing page becomes a full page load" do
    get "/tarifs", headers: inertia_headers
    assert_response :conflict
    assert_equal "http://www.example.com/tarifs", response.headers["X-Inertia-Location"]
  end

  test "the home page tells search engines what Terranova is, what it costs and who makes it" do
    get "/"
    software = json_ld_of("SoftwareApplication")
    assert_equal %w[fr nl], software["inLanguage"]
    assert_equal [ "0.00", "79.00", "49.00", "490.00", "129.00", "1290.00" ], software["offers"].map { _1["price"] }
    assert_equal "Semisto", json_ld_of("Organization")["name"]
    assert_operator json_ld_of("FAQPage")["mainEntity"].size, :>=, 5
  end

  test "a guide is a dated article with its sources" do
    get "/guides/garden-pond"
    article = json_ld_of("Article")
    assert_equal SiteGuide.find("garden-pond").updated.iso8601, article["dateModified"]
    assert_operator article["citation"].size, :>=, 5
    assert_select "a.ref[href='#source-1']"
    assert_select "li#source-1"
    assert_select "meta[property='og:type'][content=article]"

    get "/guides/nope"
    assert_response :not_found
  end

  test "the pricing page quotes the catalogue and the plans' real limits" do
    get "/tarifs"
    text = css_select("main").text.tr("\u00A0\u202F", " ")
    [ "79 €", "59 €", "49 €", "129 €", "490 €", "1 290 €", "380 €" ].each { assert_includes text, _1 }
  end

  test "the launch offer leaves the pricing page on 1 January 2027" do
    travel_to Time.find_zone("Europe/Brussels").local(2026, 12, 31, 23, 0) do
      get "/tarifs"
      assert_match(/31 décembre 2026/, response.body)
      assert_match(/441/, response.body)
    end
    travel_to Time.find_zone("Europe/Brussels").local(2027, 1, 1, 0, 1) do
      get "/tarifs"
      assert_no_match(/31 décembre 2026|441/, response.body)
    end
  end

  test "the page for municipalities waits: no link, no search result, but its address answers" do
    (addresses - SitePaths.all.fetch(:municipalities).values).each do |path|
      get path
      assert_select "a[href*=municipalities]", { count: 0 }, path
    end
    [ "/sitemap.xml", "/llms.txt" ].each { |path| get path; assert_no_match(/municipalities/, response.body, path) }
    get "/municipalities"
    assert_response :success
    assert_equal "noindex", response.headers["X-Robots-Tag"]
  end

  test "words in bold are bold on the page and plain elsewhere" do
    get "/"
    assert_select ".after strong", minimum: 5
    assert_no_match(/\*\*/, response.body)
  end

  test "llms.txt gives AI assistants the facts, the prices and every guide in both languages" do
    get "/llms.txt"
    assert_response :success
    assert_equal "text/markdown", response.media_type
    assert_includes response.body, "79 €"
    SiteGuide.slugs.each { |slug| assert_includes response.body, "http://www.example.com/nl/guides/#{slug}" }
    assert_no_match(/&amp;|&#39;|ranslation missing/, response.body)
  end

  test "the sitemap dates the marketing pages and the guides" do
    get "/sitemap.xml"
    assert_includes response.body, "<loc>http://www.example.com/nl/guides/garden-pond</loc>\n    <lastmod>"
  end
end

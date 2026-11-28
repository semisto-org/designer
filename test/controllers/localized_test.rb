require "test_helper"

# The interface language of a request (Localized) and the Dutch public site
# (config/site_paths.yml).
class LocalizedTest < ActionDispatch::IntegrationTest
  def props(path, headers: {})
    get path, headers: inertia_headers.merge(headers)
    assert_response :success
    response.parsed_body["props"]
  end

  test "French by default" do
    assert_equal "fr", props("/help")["locale"]
    assert_equal %w[fr nl], props("/help")["locales"]
  end

  test "the browser's languages choose Dutch" do
    assert_equal "nl", props("/help", headers: { "Accept-Language" => "nl-BE,nl;q=0.9,fr;q=0.8" })["locale"]
    assert_equal "fr", props("/help", headers: { "Accept-Language" => "de-DE,fr;q=0.5,nl;q=0.4" })["locale"]
    assert_equal "fr", props("/help", headers: { "Accept-Language" => "en-GB" })["locale"]
  end

  test "?lang= switches and is remembered by the browser" do
    assert_equal "nl", props("/help?lang=nl")["locale"]
    assert_equal "nl", cookies[:locale]
    assert_equal "nl", props("/help")["locale"]
    assert_equal "fr", props("/help?lang=fr")["locale"]
    assert_equal "fr", props("/help")["locale"]
  end

  test "an unknown language is ignored" do
    assert_equal "fr", props("/help?lang=xx")["locale"]
    assert_nil cookies[:locale]
  end

  test "a signed-in person's language wins over the browser's and is saved when chosen" do
    user = users(:bob)
    sign_in_as user
    assert_equal "fr", props("/account", headers: { "Accept-Language" => "nl" })["locale"]
    assert_equal "nl", props("/account?lang=nl")["locale"]
    assert_equal "nl", user.reload.locale
    cookies.delete(:locale)
    assert_equal "nl", props("/account")["locale"]
  end

  test "the page's html says its language" do
    get "/help?lang=nl"
    assert_includes response.body, '<html lang="nl">'
  end

  test "a string not yet in Dutch shows in French" do
    I18n.with_locale(:nl) do
      assert_equal "Taal", I18n.t("languages.label")
      I18n.backend.store_translations(:fr, localized_test: { french_only: "Seulement en français" })
      assert_equal "Seulement en français", I18n.t("localized_test.french_only")
    end
  end

  test "a new account takes the language it signed up in" do
    I18n.with_locale(:nl) { assert_equal "nl", User.new.locale }
    assert_equal "fr", User.new.locale
    assert_not User.new(email_address: "x@example.org", locale: "de").valid?
  end

  test "Dutch public pages have their own addresses and render in Dutch" do
    SitePaths.all.each do |page, paths|
      body = props(paths.fetch(:nl))
      assert_equal "nl", body["locale"], page
      assert_equal "fr", props(paths.fetch(:fr))["locale"], page unless page == :home
    end
  end

  test "a French address stays French, whatever the browser prefers" do
    assert_equal "fr", props("/tarifs", headers: { "Accept-Language" => "nl" })["locale"]
  end

  test "the home page sends a Dutch-speaking visitor to /nl" do
    get "/", headers: { "Accept-Language" => "nl-BE" }
    assert_redirected_to "/nl"
    get "/"
    assert_response :success
    get "/?lang=fr", headers: { "Accept-Language" => "nl-BE" }
    assert_response :success
    get "/", headers: { "Accept-Language" => "nl-BE" }
    assert_response :success, "a visitor who chose French stays on /"
  end

  test "public pages point search engines to each language" do
    get "/tarifs"
    assert_includes response.body, %(hreflang="nl-BE" href="http://www.example.com/nl/prijzen")
    assert_includes response.body, %(hreflang="x-default" href="http://www.example.com/tarifs")
    get "/nl/prijzen"
    assert_includes response.body, %(<meta property="og:locale" content="nl_BE")
  end

  test "the sitemap lists both languages" do
    get "/sitemap.xml"
    assert_includes response.body, "/nl/prijzen"
    assert_includes response.body, "/tarifs"
  end
end

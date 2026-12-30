require "test_helper"

class SiteHelperTest < ActionView::TestCase
  test "copy gets its links, escaped text and no-break spaces" do
    assert_equal %(Voir <a href="/tarifs">les tarifs</a>\u00A0: 5 &lt; 6), site_text("Voir [les tarifs](page:pricing) : 5 < 6")
    assert_equal "/guides/garden-pond", site_href("page:guides/garden-pond")
    assert_equal "/tarifs#facture", site_href("page:pricing#facture")
  end

  test "plain copy keeps the words of a link and drops a closing one" do
    assert_equal "Oui.", site_plain("Oui. [Les tarifs](page:pricing)")
    assert_equal "Voir les tarifs ici.", site_plain("Voir [les tarifs](page:pricing) ici.")
  end

  test "every picture listed exists in each width" do
    SiteHelper.pictures.each_value { |files| files.each { |f| assert Rails.root.join("app/frontend/images/site/#{f[:file]}").exist?, f[:file] } }
  end
end

require "test_helper"

class SitePathsTest < ActiveSupport::TestCase
  test "each public page has a French and a Dutch address" do
    SitePaths.all.each do |page, paths|
      assert_equal %i[fr nl], paths.keys.sort, page
      assert paths[:nl].start_with?("/nl"), page
      assert SitePaths::ACTIONS.key?(page), page
    end
  end

  test "path and find go both ways" do
    assert_equal "/nl/prijzen", SitePaths.path(:pricing, :nl)
    assert_equal "/tarifs", SitePaths.path(:pricing, :fr)
    assert_equal [ :pricing, :nl ], SitePaths.find("/nl/prijzen/")
    assert_equal [ :home, :fr ], SitePaths.find("/")
    assert_nil SitePaths.find("/maps")
  end

  test "a guide keeps its slug in the other language" do
    assert_equal "/nl/guides/garden-pond", SitePaths.translated("/guides/garden-pond", :nl)
    assert_equal "/guides/garden-pond", SitePaths.translated("/nl/guides/garden-pond", :fr)
    assert_equal "/nl/prijzen", SitePaths.translated("/tarifs", :nl)
    assert_nil SitePaths.translated("/maps", :nl)
  end
end

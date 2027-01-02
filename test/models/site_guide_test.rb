require "test_helper"

class SiteGuideTest < ActiveSupport::TestCase
  test "each guide has its Dutch twin: same drawings, pictures, internal links and next guides" do
    assert_equal SiteGuide.slugs, Dir.children(SiteGuide::DIR.join("nl")).map { File.basename(_1, ".md") }.sort
    shape = ->(guide) { [ guide.markdown.scan(/site:[a-z0-9-]+|\[\[\w+\]\]|page:[a-z0-9\/#-]+/).sort, guide.meta.slice(:formal, :order, :picture, :updated, :published), guide.meta[:next].keys ] }
    SiteGuide.slugs.each do |slug|
      french, dutch = %i[fr nl].map { |locale| I18n.with_locale(locale) { shape.(SiteGuide.find(slug)) } }
      assert_equal french, dutch, slug
    end
  end

  test "each guide cites its sources, and each reference has its source" do
    %i[fr nl].each do |locale|
      I18n.with_locale(locale) do
        SiteGuide.all.each do |guide|
          assert guide.citations.any?, "#{guide.slug} (#{locale})"
          guide.html.scan(/href="#(source-\d)"/).flatten.uniq.each { |id| assert_includes guide.html, %(id="#{id}"), "#{guide.slug} (#{locale})" }
        end
      end
    end
  end

  test "a guide's pictures exist and the guides to read next are found" do
    SiteGuide.all.each do |guide|
      guide.markdown.scan(/site:([a-z0-9-]+)/).flatten.push(guide.picture).each { |name| assert SiteHelper.pictures.key?(name), "#{guide.slug}: #{name}" }
      assert guide.next_guides.all? { |other, reason| other && reason.present? }, guide.slug
    end
  end

  test "an unknown guide is nil, whatever the address says" do
    assert_nil SiteGuide.find("../nl/garden-pond")
    assert_nil SiteGuide.find("nope")
  end
end

require "test_helper"

# The Dutch help center: every French guide has its twin in app/help/nl/,
# with the same front matter keys, buttons, links and captures, and a page
# in Dutch reads the twins (HelpArticle.localized).
class HelpArticleDutchTest < ActiveSupport::TestCase
  NL = HelpArticle::DIR.join("nl")

  def french_slugs = Dir.glob(HelpArticle::DIR.join("*.md")).map { |f| File.basename(f, ".md") }.sort
  def dutch_slugs = Dir.glob(NL.join("*.md")).map { |f| File.basename(f, ".md") }.sort - [ "README" ]

  def front_matter(file) = YAML.safe_load(HelpArticle::FRONT_MATTER.match(File.read(file))[1])
  def body(file) = File.read(file).sub(HelpArticle::FRONT_MATTER, "")

  test "every French guide has a Dutch twin, and every twin a French guide" do
    assert_equal [], french_slugs - dutch_slugs, "write app/help/nl/<slug>.md for these guides"
    assert_equal [], dutch_slugs - french_slugs, "these Dutch guides have no French original"
  end

  test "a twin keeps the French category and order, and translates title and summary" do
    french_slugs.each do |slug|
      next unless NL.join("#{slug}.md").exist?
      fr, nl = front_matter(HelpArticle::DIR.join("#{slug}.md")), front_matter(NL.join("#{slug}.md"))
      assert_equal fr["category"], nl["category"], "#{slug}: category is the French grouping key"
      assert_equal fr["order"], nl["order"], "#{slug}: order"
      assert nl["title"].present? && nl["summary"].present?, "#{slug}: title and summary"
    end
  end

  test "a twin keeps the buttons, guide links and captures of its French guide" do
    links = ->(text) { text.scan(%r{\]\(((?:action:panel/|/help/)[^)\s#]+)}).flatten.uniq.sort }
    captures = ->(text) { text.scan(%r{/help/captures/[a-z0-9-]+\.webp}).uniq.sort }
    french_slugs.each do |slug|
      next unless NL.join("#{slug}.md").exist?
      fr, nl = body(HelpArticle::DIR.join("#{slug}.md")), body(NL.join("#{slug}.md"))
      assert_equal links.(fr), links.(nl), "#{slug}: panel buttons and /help links"
      assert_equal captures.(fr), captures.(nl), "#{slug}: captures"
    end
  end

  test "the Dutch season card points to the same guides" do
    fr = YAML.safe_load_file(HelpArticle::DIR.join("seasons.yml"))
    nl = YAML.safe_load_file(NL.join("seasons.yml"))
    assert_equal fr.transform_values { |e| e["guides"] }, nl.transform_values { |e| e["guides"] }
  end

  test "in Dutch the help center reads the twins, the Dutch lexicon and category names" do
    I18n.with_locale(:nl) do
      article = HelpArticle.find("creer-sa-premiere-carte")
      assert_equal front_matter(NL.join("creer-sa-premiere-carte.md"))["title"], article.title
      assert_equal "Starten", article.as_json[:category]
      assert_equal "Je terrein observeren", HelpArticle.categories.find { |c| c[:stage] == "observe" }[:name]
      assert HelpGlossary.terms.any? { |t| t.term == "Voedselbos" }
      assert HelpArticle.season(Date.new(2027, 1, 10))[:title].start_with?("Januari")
      assert_includes HelpArticle.search("vijver").map(&:slug), "le-bilan-de-l-eau"
    end
    assert_equal "Créer sa première carte", HelpArticle.find("creer-sa-premiere-carte").title
    assert HelpGlossary.terms.any? { |t| t.term == "Jardin-forêt" }
  end

  test "a guide without its twin yet shows in French" do
    assert_equal HelpArticle::DIR.join("seasons.yml").to_s, HelpArticle.localized("seasons.yml", "fr")
    assert_equal HelpArticle::DIR.join("absent.md").to_s, HelpArticle.localized("absent.md", "nl")
  end
end

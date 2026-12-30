# A guide of the public website: a Markdown file of app/guides/ (French, its
# Dutch twin in app/guides/nl/), with a front matter:
#
#   title, seo_title (optional, for search results), description, lead,
#   published, updated (dates), order, formal (« vous »), picture (shown to
#   search engines and on shared links), next (three guides to read after it,
#   { slug: why }), ask (the question of its address field, `[[door]]`)
#
# On top of Markdown: `![alt](site:<picture> "caption")` shows a picture of
# app/frontend/images/site, `[[field]]` a drawing of app/views/site, and
# `[label](page:farms)` leads to a public page in the visitor's language.
class SiteGuide
  DIR = Rails.root.join("app/guides")
  DRAWINGS = %w[field alleys pond door].freeze
  FRONT_MATTER = /\A---\s*\n(.*?)\n---\s*\n/m
  OPTIONS = { extension: { table: true, autolink: true, header_ids: "" }, render: { unsafe: false } }.freeze
  ANCHOR = %r{<a [^>]*class="anchor"[^>]*></a>}
  # What a rendered paragraph may stand for: a picture or a drawing.
  PICTURE = %r{<p><img src="site:([a-z0-9-]+)" alt="([^"]*)"(?: title="([^"]*)")? /></p>}
  DRAWING = %r{<p>\[\[(#{DRAWINGS.join('|')})\]\]</p>}

  attr_reader :slug, :meta, :markdown

  class << self
    def slugs = @slugs ||= Dir.children(DIR).filter_map { |file| File.basename(file, ".md") if file.end_with?(".md") }.sort

    def all = slugs.map { find(_1) }.sort_by { _1.meta[:order] }

    def find(slug)
      return unless slugs.include?(slug)
      twin = DIR.join(I18n.locale.to_s, "#{slug}.md")
      new(slug, (twin.exist? ? twin : DIR.join("#{slug}.md")).read)
    end
  end

  def initialize(slug, text)
    match = FRONT_MATTER.match(text)
    @slug, @markdown = slug, match.post_match
    @meta = YAML.safe_load(match[1], permitted_classes: [ Date ], symbolize_names: true)
  end

  def title = meta[:title]
  def lead = meta[:lead]
  def updated = meta[:updated]
  def published = meta[:published]
  def picture = meta[:picture]
  def formal? = meta[:formal]
  # The guides to read after this one, each with its reason.
  def next_guides = meta.fetch(:next, {}).map { |slug, reason| [ self.class.find(slug.to_s), reason ] }
  def path = "#{SitePaths.path(:guides)}/#{slug}"

  # The body in HTML, prices filled in; the view turns pictures, drawings and
  # page links into markup.
  def html = Commonmarker.to_html(format(markdown.gsub(/%(?!\{)/, "%%"), **SitePrices.vars), options: OPTIONS, plugins: { syntax_highlighter: nil }).gsub(ANCHOR, "")

  # The titles of the body, for « on this page »: [[id, text]].
  def headings = html.scan(%r{<h2 id="([^"]+)">(.*?)</h2>}m)

  def words = markdown.split.size
end

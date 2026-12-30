# Helpers of the server-rendered public website (app/views/site, layout
# `site`): copy with its typography and links, pictures of
# app/frontend/images/site in several widths, prices of the catalogue.
module SiteHelper
  NBSP = "\u00A0".freeze
  IMAGES = "app/frontend/images/site".freeze
  LINK = /\[([^\]]+)\]\(([^)\s]+)\)/

  # French typography, like typo() in lib/content.ts: no line starts with a
  # lone punctuation mark or a dangling unit.
  def typo(text)
    text.to_s
      .gsub(/(?<=\s|\()'([^'\n]+)'(?=[\s,.)]|\z)/, "‘\\1’").tr("'", "’")
      .gsub(/ (?=[:;?!»%])/, NBSP)
      .gsub("« ", "«#{NBSP}")
      .gsub(/(\d) (?=\d{3}\b)/, "\\1#{NBSP}")
      .gsub(/(\d) (?=(?:€|m²|m\b|cm\b|ha\b|km\b|Go\b|GB\b|ares?\b|ans?\b|jaar\b|jours?\b|dagen\b|heures\b|uur\b|cartes?\b|kaart|mois\b))/, "\\1#{NBSP}")
  end

  # A string of config/locales/marketing.*.yml, relative to the page
  # (`site_copy("hero.title")`), with its prices filled in and its links:
  # `[label](page:pricing)` leads to a public page in the visitor's
  # language, `[label](/help/…)` anywhere else.
  def site_copy(key, **vars)
    site_text(I18n.t("marketing.#{key}", **site_vars, **vars))
  end

  def site_list(key, **vars)
    Array(I18n.t("marketing.#{key}", deep_interpolation: true, **site_vars, **vars))
  end

  def site_text(text)
    html = +""
    rest = typo(text)
    while (match = LINK.match(rest))
      html << ERB::Util.html_escape(match.pre_match) << link_to(match[1], site_href(match[2]))
      rest = match.post_match
    end
    (html << ERB::Util.html_escape(rest)).html_safe
  end

  # A title: « jardin-forêt » and « voedselbos » words never break at their hyphen.
  def site_title(key, **vars)
    site_copy(key, **vars).gsub(/[[:alpha:]]+-[[:alpha:]]+(?:-[[:alpha:]]+)*/) { |word| tag.span(word, class: "nb") }.html_safe
  end

  # The same copy for an attribute or structured data: no markup.
  def site_plain(text) = typo(text).gsub(LINK, '\1')

  def site_href(target)
    return target unless target.start_with?("page:")
    page, anchor = target.delete_prefix("page:").split("#")
    [ SitePaths.path(page), anchor ].compact.join("#")
  end

  def site_path(page) = SitePaths.path(page)

  def site_vars = @site_vars ||= SitePrices.vars

  # A picture in the widths made for it (name-1200.webp, name-640.webp…).
  # `sizes` says how wide it shows; the first screen's picture is `eager`.
  def site_picture(name, alt:, sizes: "100vw", eager: false, **options)
    files = SiteHelper.pictures.fetch(name)
    widest = files.last
    image_tag vite_asset_path("images/site/#{widest[:file]}"),
      alt: site_plain(alt), width: widest[:width], height: widest[:height], sizes:,
      srcset: files.map { |f| "#{vite_asset_path("images/site/#{f[:file]}")} #{f[:width]}w" }.join(", "),
      loading: (eager ? nil : "lazy"), decoding: "async", fetchpriority: (eager ? "high" : nil), **options
  end

  # name → its files, narrowest first, with their real size (config/site_pictures.yml,
  # so no page has to open a picture to know it).
  def self.pictures
    @pictures ||= YAML.load_file(Rails.root.join("config/site_pictures.yml")).to_h { |name, sizes|
      [ name, sizes.map { |width, height| { file: "#{name}-#{width}.webp", width:, height: } }.sort_by { _1[:width] } ]
    }
  end

  # Harvest months as a gardener says them: « juin à août », « févr., nov. ».
  def site_months(months)
    names = t("marketing.month_short")
    runs = months.sort.slice_when { |a, b| b != a + 1 }.to_a
    runs = [ runs.pop + runs.shift, *runs ] if runs.many? && runs.first.first == 1 && runs.last.last == 12
    runs.map { |run| run.one? ? names[run.first - 1] : t("marketing.month_run", from: names[run.first - 1], to: names[run.last - 1]) }.join(", ")
  end

  # The page in the other language: « Nederlands » on a French page.
  def site_language_links
    page, = SitePaths.find(request.path)
    I18n.available_locales.map { |locale| [ locale, page ? SitePaths.path(page, locale) : "?lang=#{locale}" ] }
  end
end

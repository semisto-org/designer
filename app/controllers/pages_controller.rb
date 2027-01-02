# The public website: visitors land here, signed-in users go to their maps.
class PagesController < ApplicationController
  include PublicMeta
  include SitePages

  allow_unauthenticated_access

  def home
    return redirect_to(maps_path) if authenticated?
    # « / » is the door most people type: a Dutch-speaking visitor goes to /nl.
    return redirect_to(SitePaths.path(:home, :nl)) if params[:lang].blank? && preferred_locale == "nl"
    render_site :home, json_ld: [ website_json_ld, faq_page(t("marketing.home.faq.items")) ]
  end

  def farms = render_audience(:farms)
  def professionals = render_audience(:professionals)
  # Kept for later (Michael, 2 January 2027: too early for municipalities):
  # the page answers at its address, but nothing links to it and search engines are told to skip it.
  def municipalities
    response.set_header("X-Robots-Tag", "noindex")
    render_audience(:municipalities)
  end
  def about = render_site(:about)

  # Long reads, dated and sourced (app/guides/*.md).
  def guides
    guides = SiteGuide.all
    render_site :guides, guides:, json_ld: [ guide_list_json_ld(guides) ]
  end

  def guide
    guide = SiteGuide.find(params[:slug]) or raise ActionController::RoutingError, "Unknown guide"
    @site_updated_on, @site_og_type = guide.updated.iso8601, "article"
    render_site :guide, guide:, seo: { title: guide.meta[:seo_title] || guide.title, description: guide.meta[:description] }, json_ld: [ article_json_ld(guide) ]
  end

  def features = render_audience(:features)

  def gallery = render_public("pages/gallery", page: :gallery, props: { gallery: gallery_cards })

  def pricing
    # The launch offer's question leaves the page once the offer is over.
    launch_offer = Billing::Catalog.launch_offer?
    faq = t("marketing.pricing.faq.items", deep_interpolation: true, **SitePrices.vars).reject { _1[:only_during] == "launch_offer" && !launch_offer }
    render_site :pricing, json_ld: [ faq_page(faq) ], faq:, launch_offer:
  end

  def drone = render_public("pages/drone", page: :drone, props: { priceCents: Billing::Catalog.find("drone").price_cents })
  def open_source = render_public("pages/open_source", page: :open_source)

  # What a page view of Terranova costs, measured after each deployment
  # (EcoMeasurement). The JSON also tells the « EcoIndex » workflow which
  # commit is online, so it measures only once the new one is.
  def ecoconception
    props = { measurements: EcoMeasurement.latest_with_history, commit: ENV["SOURCE_COMMIT"].presence }
    respond_to do |format|
      format.html { render_public "pages/ecoconception", page: :ecoconception, props: }
      format.json { render json: props }
    end
  end
  # The plant database, for visitors: what the catalogue holds and does,
  # with real figures. plantes.semisto.org (Semisto's former database, on
  # Notion) redirects here with the old page's path in `from`.
  def plants
    render_public "pages/plants", page: :plants, props: PlantCatalogueShowcase.new(from: params[:from]).as_json, json_ld: {
      "@context" => "https://schema.org",
      "@type" => "Dataset",
      "name" => t("site.seo.plants.title"),
      "description" => t("site.seo.plants.description"),
      "url" => canonical_url,
      "inLanguage" => I18n.locale.to_s,
      "creator" => { "@type" => "Organization", "name" => "Semisto", "url" => "https://www.semisto.org" }
    }
  end

  def privacy = render_legal(:privacy)
  def terms = render_legal(:terms)

  # The public pages, the guides and every help article, for search engines:
  # [address, day of the last change, { language => address }].
  def sitemap
    @urls = SitePaths.all.except(:municipalities).flat_map { |page, paths| sitemap_entries(paths, (SITE_UPDATED_ON if marketing_page?(page))) }
    @urls += SiteGuide.all.flat_map { |guide| sitemap_entries(SitePaths.all.fetch(:guides).transform_values { "#{_1}/#{guide.slug}" }, guide.updated.iso8601) }
    @urls += sitemap_entries({ fr: "/help" }, nil)
    @urls += HelpArticle.all.flat_map { |article| sitemap_entries({ fr: "/help/#{article.slug}" }, nil) }
    render formats: :xml
  end

  # The site in one Markdown file for AI assistants (llmstxt.org), in each language.
  def llms
    render plain: I18n.available_locales.map { |locale| I18n.with_locale(locale) { render_to_string("site/llms", formats: :text, layout: false) } }.join("\n"), content_type: "text/markdown; charset=utf-8"
  end

  private
    def marketing_page?(page) = I18n.exists?("marketing.#{page}.seo", :fr)

    def sitemap_entries(paths, updated_on)
      alternates = paths.many? ? paths : {}
      paths.values.map { |path| [ path, updated_on, alternates ] }
    end

    # The address says the language: /tarifs is French, /nl/prijzen Dutch.
    def page_locale = valid_locale(params[:lang]) || I18n.default_locale.to_s

    def gallery_cards
      MapPublication.in_gallery.includes(:map).with_attached_preview_image.map(&:as_gallery_card)
    end

    # The legal texts are also written into the HTML (layouts/application),
    # so readers without JavaScript see them: Google checks the privacy
    # policy that way before it shows the app's name on its sign-in screen.
    def render_legal(namespace)
      @legal_text = { namespace:, vars: { email: Billing.contact_email, **SitePrices.vars } }
      render_public "pages/#{namespace}", page: namespace, props: { contactEmail: Billing.contact_email, catalog: Billing::Catalog.as_json, memberPriceCents: Billing::Catalog.member_price_cents }
    end

    # A page for one kind of visitor, with its own questions.
    def render_audience(page) = render_site(page, json_ld: [ faq_page(t("marketing.#{page}.faq.items", deep_interpolation: true, **SitePrices.vars)) ])

    def website_json_ld = { "@type" => "WebSite", "name" => PublicMeta::SITE_NAME, "url" => root_url, "inLanguage" => %w[fr nl], "publisher" => { "@id" => SitePages::ORGANIZATION["@id"] } }
end

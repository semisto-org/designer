# The public website: visitors land here, signed-in users go to their maps.
class PagesController < ApplicationController
  include PublicMeta

  allow_unauthenticated_access

  def home
    return redirect_to(maps_path) if authenticated?
    # « / » is the door most people type: a Dutch-speaking visitor goes to /nl.
    return redirect_to(SitePaths.path(:home, :nl)) if params[:lang].blank? && preferred_locale == "nl"
    render_public "pages/home", page: :home, props: { catalog: Billing::Catalog.as_json }, json_ld: {
      "@context" => "https://schema.org",
      "@type" => "WebApplication",
      "name" => PublicMeta::SITE_NAME,
      "url" => root_url,
      "applicationCategory" => "DesignApplication",
      "inLanguage" => I18n.locale.to_s,
      "description" => t("site.seo.home.description"),
      "license" => "https://www.gnu.org/licenses/agpl-3.0.html",
      "publisher" => { "@type" => "Organization", "name" => "Semisto", "url" => "https://www.semisto.org" }
    }
  end

  # A visit of a real notebook (the map Semisto chose in « Carnets ouverts »),
  # then the gallery.
  def features
    tour = MapPublication.site_tour
    render_public "pages/features", page: :features, props: {
      tour: tour && tour.as_public.merge(path: tour.public_path),
      gallery: gallery_cards
    }
  end

  def gallery = render_public("pages/gallery", page: :gallery, props: { gallery: gallery_cards })

  def pricing
    render_public "pages/pricing", page: :pricing, json_ld: faq_json_ld, props: {
      catalog: Billing::Catalog.as_json,
      memberPriceCents: Billing::Catalog.member_price_cents,
      contactEmail: Billing.contact_email
    }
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

  # The public pages and every help article, for search engines.
  def sitemap
    priorities = { home: 1.0, features: 0.9, pricing: 0.9, gallery: 0.6, drone: 0.6, open_source: 0.5, ecoconception: 0.4, plants: 0.7, privacy: 0.2, terms: 0.2 }
    @urls = priorities.flat_map { |page, priority| SitePaths.all.fetch(page).values.map { [ _1, priority ] } }
    @urls << [ "/help", 0.7 ]
    @urls += HelpArticle.all.map { |article| [ "/help/#{article.slug}", 0.6 ] }
    render formats: :xml
  end

  private
    # The address says the language: /tarifs is French, /nl/prijzen Dutch.
    def page_locale = valid_locale(params[:lang]) || I18n.default_locale.to_s

    def gallery_cards
      MapPublication.in_gallery.includes(:map).with_attached_preview_image.map(&:as_gallery_card)
    end

    # The legal texts are also written into the HTML (layouts/application),
    # so readers without JavaScript see them: Google checks the privacy
    # policy that way before it shows the app's name on its sign-in screen.
    def render_legal(namespace)
      @legal_text = { namespace:, vars: { email: Billing.contact_email, **price_vars } }
      render_public "pages/#{namespace}", page: namespace, props: { contactEmail: Billing.contact_email, catalog: Billing::Catalog.as_json, memberPriceCents: Billing::Catalog.member_price_cents }
    end

    # The prices the pricing copy, the FAQ and the terms quote, as in pricing.tsx.
    def price_vars
      vars = %w[yearly atelier bureau drone].to_h { |key| [ key.to_sym, euros(Billing::Catalog.fetch(key).price_cents) ] }
      %w[atelier bureau].each do |key|
        plan = Billing::Catalog.fetch(key)
        vars[:"#{key}_yearly"] = euros(plan.yearly_price_cents)
        vars[:"#{key}_launch"] = euros(Billing::Catalog.launch_offer? ? plan.launch_price_cents : plan.yearly_price_cents)
      end
      vars.merge(member: euros(Billing::Catalog.member_price_cents), email: Billing.contact_email)
    end

    # "79 €", "55,30 €", like formatPrice in lib/money.ts.
    def euros(cents)
      precision = (cents % 100).zero? ? 0 : 2
      ActiveSupport::NumberHelper.number_to_currency(cents / 100.0, unit: "€", format: "%n %u", separator: ",", delimiter: " ", precision:)
    end

    # The pricing FAQ as schema.org FAQPage, straight from the page copy.
    def faq_json_ld
      items = Array(t("site.pricing.faq.items")).reject { |item| item[:only_during] == "launch_offer" && !Billing::Catalog.launch_offer? }
      return if items.empty?
      vars = price_vars
      items = items.map { |item| item.slice(:q, :a).transform_values { |text| I18n.interpolate(text.to_s, vars) } }
      {
        "@context" => "https://schema.org",
        "@type" => "FAQPage",
        "mainEntity" => items.map do |item|
          { "@type" => "Question", "name" => item[:q], "acceptedAnswer" => { "@type" => "Answer", "text" => item[:a] } }
        end
      }
    end
end

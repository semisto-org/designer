# The public website's own pages, written in full on the server
# (app/views/site, layout `site`): search engines and AI assistants read
# them without running JavaScript, and a visitor downloads no application.
# An Inertia link from the application gets a full page load.
module SitePages
  extend ActiveSupport::Concern

  included { helper_method :canonical_url, :language_alternates }

  ORGANIZATION = {
    "@type" => "Organization", "@id" => "https://www.semisto.org/#organization", "name" => "Semisto", "url" => "https://www.semisto.org",
    "email" => "hello@semisto.org", "vatID" => "BE0790631657", "foundingLocation" => "Belgium",
    "address" => { "@type" => "PostalAddress", "streetAddress" => "Fonds d'Ahinvaux 1", "postalCode" => "5530", "addressLocality" => "Yvoir", "addressCountry" => "BE" },
    "sameAs" => [ "https://www.instagram.com/semistogram/", "https://www.linkedin.com/company/semisto", "https://www.youtube.com/@semisto", "https://github.com/semisto-org" ]
  }.freeze

  # Day the copy was last reviewed, and the picture a shared link shows.
  TITLE_ROOM = 62
  SITE_UPDATED_ON = "2026-12-30".freeze
  SITE_IMAGES = { home: "home", features: "features", farms: "farms", professionals: "professionals", municipalities: "municipalities", about: "about", pricing: "pricing", guides: "guides" }.freeze

  private
    # Renders app/views/site/<page> with its title and description
    # (marketing.<page>.seo) and structured data.
    def render_site(page, json_ld: [], seo: nil, **locals)
      return inertia_location(request.original_url) if request.inertia?
      @site_page = page
      seo ||= t("marketing.#{page}.seo", deep_interpolation: true, **SitePrices.vars)
      @site_title = helpers.typo(site_page_title(seo[:title]))
      @site_description = helpers.typo(seo[:description])
      image = locals[:guide] ? "guide-#{locals[:guide].slug}" : SITE_IMAGES[page]
      @site_image = image && helpers.vite_asset_path("images/site/og-#{image}.jpg")
      @site_json_ld = { "@context" => "https://schema.org", "@graph" => [ ORGANIZATION, software_json_ld, web_page_json_ld, breadcrumb_json_ld(page, seo[:title]), *json_ld ].compact }
      render "site/#{page}", layout: "site", formats: :html, locals:
    end

    # The product's name closes a title when search results have room for it.
    def site_page_title(title)
      signed = "#{title} · Terranova"
      title.include?("Terranova") || signed.length > TITLE_ROOM ? title : signed
    end

    def software_json_ld
      {
        "@type" => "SoftwareApplication", "@id" => "#{root_url}#software", "name" => PublicMeta::SITE_NAME, "alternateName" => "Terranova", "url" => root_url,
        "applicationCategory" => "DesignApplication", "operatingSystem" => "Web", "inLanguage" => %w[fr nl],
        "description" => t("marketing.home.seo.description"), "license" => "https://www.gnu.org/licenses/agpl-3.0.html", "isAccessibleForFree" => true,
        "publisher" => { "@id" => ORGANIZATION["@id"] },
        "featureList" => t("marketing.feature_list"), "screenshot" => "#{request.base_url}#{helpers.vite_asset_path("images/site/ui-year-15-1440.webp")}",
        "offers" => [ offer("free", 0, nil), offer("yearly", Billing::Catalog.fetch("yearly").price_cents, "ANN") ] +
          %w[atelier bureau].flat_map { |key| plan = Billing::Catalog.fetch(key); [ offer(key, plan.price_cents, "MON"), offer(key, plan.yearly_price_cents, "ANN") ] }
      }
    end

    # One price and what it pays for: a month (MON) or a year (ANN).
    def offer(key, cents, unit)
      price = { "price" => format("%.2f", cents / 100.0), "priceCurrency" => "EUR" }
      { "@type" => "Offer", "name" => t("site.pricing.compare.columns.#{key}"), "url" => "#{request.base_url}#{SitePaths.path(:pricing)}", **price,
        "priceSpecification" => ({ "@type" => "UnitPriceSpecification", **price, "valueAddedTaxIncluded" => true, "billingDuration" => 1, "unitCode" => unit } if unit) }.compact
    end

    def web_page_json_ld
      { "@type" => "WebPage", "@id" => "#{canonical_url}#page", "url" => canonical_url, "name" => @site_title, "description" => @site_description, "inLanguage" => I18n.locale.to_s,
        "dateModified" => @site_updated_on || SITE_UPDATED_ON, "about" => { "@id" => "#{root_url}#software" }, "publisher" => { "@id" => ORGANIZATION["@id"] } }
    end

    def breadcrumb_json_ld(page, title)
      return if page == :home
      steps = [ [ PublicMeta::SITE_NAME, SitePaths.path(:home) ] ]
      steps << [ t("marketing.guides.seo.title"), SitePaths.path(:guides) ] if page == :guide
      items = [ *steps.map { |name, path| [ name, "#{request.base_url}#{path}" ] }, [ title, canonical_url ] ]
      { "@type" => "BreadcrumbList", "itemListElement" => items.map.with_index(1) { |(name, item), position| { "@type" => "ListItem", position:, name:, item: } } }
    end

    def site_guide_image(guide) = helpers.vite_asset_path("images/site/#{SiteHelper.pictures.fetch(guide.picture).last[:file]}")

    def guide_list_json_ld(guides)
      { "@type" => "ItemList", "itemListElement" => guides.map.with_index(1) { |guide, position|
        { "@type" => "ListItem", position:, name: guide.title, url: "#{request.base_url}#{guide.path}" } } }
    end

    def article_json_ld(guide)
      { "@type" => "Article", "headline" => guide.title, "description" => guide.meta[:description], "inLanguage" => I18n.locale.to_s, "datePublished" => guide.published.iso8601, "dateModified" => guide.updated.iso8601,
        "image" => "#{request.base_url}#{site_guide_image(guide)}",
        "mainEntityOfPage" => canonical_url, "wordCount" => guide.words, "citation" => guide.citations.map { |name, url| { "@type" => "CreativeWork", "name" => name, "url" => url } }, "author" => { "@id" => ORGANIZATION["@id"] }, "publisher" => { "@id" => ORGANIZATION["@id"] } }
    end

    # Questions and answers of a page, as schema.org FAQPage.
    def faq_page(items)
      { "@type" => "FAQPage", "mainEntity" => items.map { |item|
        { "@type" => "Question", "name" => item[:q], "acceptedAnswer" => { "@type" => "Answer", "text" => helpers.site_plain(item[:a]) } }
      } }
    end
end

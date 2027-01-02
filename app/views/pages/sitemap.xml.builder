xml.instruct!
xml.urlset xmlns: "http://www.sitemaps.org/schemas/sitemap/0.9", "xmlns:xhtml": "http://www.w3.org/1999/xhtml" do
  @urls.each do |path, updated_on, alternates|
    xml.url do
      xml.loc "#{request.base_url}#{path}"
      xml.lastmod updated_on if updated_on
      alternates.each { |locale, address| xml.tag! "xhtml:link", rel: "alternate", hreflang: locale, href: "#{request.base_url}#{address}" }
      xml.tag! "xhtml:link", rel: "alternate", hreflang: "x-default", href: "#{request.base_url}#{alternates[:fr]}" if alternates[:fr]
    end
  end
end

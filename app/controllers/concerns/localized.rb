# The interface language of a request: French (the default) or Dutch.
#
# In order: a language just chosen (`?lang=nl`, from LanguageSwitch, or a
# Dutch address of the public site), the language a public page's address
# says (PagesController: /tarifs is French), the signed-in person's own (`users.locale`), the one this browser chose before
# (cookie `locale`), the browser's own languages (Accept-Language), French.
# Strings missing in Dutch fall back to French (config.i18n.fallbacks).
module Localized
  extend ActiveSupport::Concern

  COOKIE = :locale

  included do
    around_action :switch_locale
  end

  class_methods do
    def locale_codes = I18n.available_locales.map(&:to_s)

    # The best of the browser's languages we speak: `nl-BE,nl;q=0.9,fr;q=0.8` → "nl".
    def locale_from_accept_language(header)
      header.to_s.split(",").filter_map { |part|
        code, *params = part.strip.split(";")
        quality = params.find { _1.strip.start_with?("q=") }&.split("=")&.last&.to_f || 1.0
        [ code.to_s.strip.downcase.split("-").first, quality ] if quality.positive?
      }.sort_by { -_2 }.map(&:first).find { locale_codes.include?(_1) }
    end
  end

  private
    def switch_locale(&)
      I18n.with_locale(request_locale, &)
    end

    def request_locale
      chosen = valid_locale(params[:lang])
      remember_locale(chosen) if chosen
      chosen || page_locale || preferred_locale || I18n.default_locale.to_s
    end

    # A page whose address says its language (the public site: /tarifs is
    # French, /nl/prijzen Dutch, SitePaths) overrides this.
    def page_locale = nil

    # The language this visitor would pick, the address aside.
    def preferred_locale
      (valid_locale(Current.user.locale) if authenticated?) ||
        valid_locale(cookies[COOKIE]) ||
        self.class.locale_from_accept_language(request.headers["Accept-Language"])
    end

    def valid_locale(code) = (code.to_s if self.class.locale_codes.include?(code.to_s))

    # Kept for the browser, and for the person when signed in (never while
    # impersonating: the admin's choice is not theirs).
    def remember_locale(code)
      cookies[COOKIE] = { value: code, expires: 1.year, same_site: :lax }
      user = Current.user if authenticated?
      user.update_column(:locale, code) if user && user.locale != code && !impersonating?
    end
end

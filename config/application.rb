require_relative "boot"
require_relative "app_hosts"

require "rails"
# Pick the frameworks you want:
require "active_model/railtie"
require "active_job/railtie"
require "active_record/railtie"
require "active_storage/engine"
require "action_controller/railtie"
require "action_mailer/railtie"
# require "action_mailbox/engine"
require "action_text/engine"
require "action_view/railtie"
require "action_cable/engine"
require "rails/test_unit/railtie"

# Require the gems listed in Gemfile, including any gems
# you've limited to :test, :development, or :production.
Bundler.require(*Rails.groups)

module Designer
  class Application < Rails::Application
    # Initialize configuration defaults for originally generated Rails version.
    config.load_defaults 8.1

    # Please, add to the `ignore` list any other `lib` subdirectories that do
    # not contain `.rb` files, or that should not be reloaded or eager loaded.
    # Common ones are `templates`, `generators`, or `middleware`, for example.
    config.autoload_lib(ignore: %w[assets middleware tasks])

    # Configuration for the application, engines, and railties goes here.
    #
    # These settings can be overridden in specific environments using the files
    # in config/environments, which are processed later.
    #
    # config.time_zone = "Central Time (US & Canada)"
    # config.eager_load_paths << Rails.root.join("extras")

    # Don't generate system test files.
    config.generators.system_tests = nil

    # Interface in French and Dutch (config/locales/<area>.fr.yml and
    # <area>.nl.yml); translation keys in English. A string not yet in Dutch
    # shows in French (Localized picks the request's language).
    config.i18n.default_locale = :fr
    config.i18n.available_locales = %i[fr nl]
    config.i18n.fallbacks = [ :fr ]
    config.time_zone = "Brussels"

    # Blind copy of every outgoing e-mail to MAIL_BCC_ADDRESS when set (beta follow-up).
    config.action_mailer.interceptors = %w[MailBccInterceptor]

    # A 404 must never be cached by the browser or a proxy (see the class).
    require_relative "../lib/middleware/no_store_not_found"
    config.middleware.insert_before 0, NoStoreNotFound

    # designer.semisto.org, the first address, sends its pages to the
    # current one (see the class); machines keep being served there.
    require_relative "../lib/middleware/legacy_host_redirect"
    config.middleware.insert_after NoStoreNotFound, LegacyHostRedirect
  end
end

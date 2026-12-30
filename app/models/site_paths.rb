# The public website's addresses in each language (config/site_paths.yml):
# `/tarifs` in French is `/nl/prijzen` in Dutch.
module SitePaths
  FILE = Rails.root.join("config/site_paths.yml")
  ACTIONS = { home: :home, features: :features, farms: :farms, professionals: :professionals,
              municipalities: :municipalities, about: :about, pricing: :pricing, gallery: :gallery, drone: :drone,
              open_source: :open_source, ecoconception: :ecoconception, plants: :plants,
              privacy: :privacy, terms: :terms }.freeze

  def self.all = @all ||= YAML.load_file(FILE).to_h { |page, paths| [ page.to_sym, paths.transform_keys(&:to_sym) ] }.freeze

  def self.path(page, locale = I18n.locale) = all.fetch(page.to_sym).fetch(locale.to_sym) { all.fetch(page.to_sym).fetch(:fr) }

  # The page a public address shows, and in which language: "/nl/prijzen" → [:pricing, :nl].
  def self.find(path)
    path = path == "/" ? "/" : path.to_s.chomp("/")
    all.each { |page, paths| paths.each { |locale, value| return [ page, locale ] if value == path } }
    nil
  end
end

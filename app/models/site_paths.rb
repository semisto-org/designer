# The public website's addresses in each language (config/site_paths.yml):
# `/tarifs` in French is `/nl/prijzen` in Dutch.
module SitePaths
  FILE = Rails.root.join("config/site_paths.yml")
  ACTIONS = { home: :home, features: :features, farms: :farms, professionals: :professionals,
              municipalities: :municipalities, about: :about, guides: :guides, pricing: :pricing, gallery: :gallery, drone: :drone,
              open_source: :open_source, ecoconception: :ecoconception, plants: :plants,
              privacy: :privacy, terms: :terms }.freeze

  def self.all = @all ||= YAML.load_file(FILE).to_h { |page, paths| [ page.to_sym, paths.transform_keys(&:to_sym) ] }.freeze

  def self.path(page, locale = I18n.locale) = all.fetch(page.to_sym).fetch(locale.to_sym) { all.fetch(page.to_sym).fetch(:fr) }

  # The same page's address in another language, guides included.
  def self.translated(path, locale)
    page, = find(path)
    return self.path(page, locale) if page
    all.fetch(:guides).each_value do |root|
      return "#{self.path(:guides, locale)}/#{path.delete_prefix("#{root}/")}" if path.start_with?("#{root}/")
    end
    nil
  end

  # The page a public address shows, and in which language: "/nl/prijzen" → [:pricing, :nl].
  def self.find(path)
    path = path == "/" ? "/" : path.to_s.chomp("/")
    all.each { |page, paths| paths.each { |locale, value| return [ page, locale ] if value == path } }
    nil
  end
end

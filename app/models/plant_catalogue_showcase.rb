# What the public page of the plant database (/plant-database) shows of the
# real catalogue: how many species and varieties, how many per strata, what
# can be harvested and what flowers this month. It also receives the people
# who still follow a link to plantes.semisto.org, Semisto's former plant
# database on Notion: the old address is redirected here with its path in
# `from`, and the species that page was about is looked up by its name.
class PlantCatalogueShowcase
  # Names shown per list of « Ce mois-ci »; the count says the rest.
  MONTH_SAMPLE = 8
  ZONE = "Europe/Brussels".freeze
  # The month columns read, as fixed SQL (never built from input).
  MONTH_SQL = {
    # As PlantSpecies#picking_months: nothing to pick on an inedible plant.
    harvest_months: "? = ANY(plant_species.harvest_months) AND (plant_species.edible_rating IS NOT NULL OR cardinality(plant_species.edible_parts) > 0)",
    flowering_months: "? = ANY(plant_species.flowering_months)"
  }.freeze

  def initialize(from: nil, locale: I18n.locale, today: Time.current.in_time_zone(ZONE).to_date)
    @from = from.to_s
    @locale = locale.to_s
    @today = today
  end

  def as_json(*)
    catalogue.merge(arrival:)
  end

  # The figures and lists change slowly: an hour of cache, per language and month.
  def catalogue
    Rails.cache.fetch([ "plant-catalogue-showcase", @locale, @today.month, PlantSpecies.maximum(:updated_at)&.to_i ], expires_in: 1.hour) do
      {
        speciesCount: species.count,
        varietyCount: PlantVariety.where(species_id: species.select(:id)).count,
        strata: PlantVocabulary::STRATA.index_with { |key| strata_counts.fetch(key, 0) },
        month: { number: @today.month, harvest: month_list(:harvest_months), flowering: month_list(:flowering_months) }
      }
    end
  end

  # { query: "Malus domestica", species: { name:, latinName:, path: } | nil },
  # or nil when the visitor did not come from an old page.
  def arrival
    query = self.class.name_from_notion_path(@from)
    return nil if query.blank?
    found = PlantSpecies.reviewed.find_by_latin_name(query) || PlantSpecies.reviewed.matching(query).alphabetical.first
    { query:, species: found && { name: display_name(found), latinName: found.latin_name, path: "/plants/#{found.to_param}" } }
  end

  # A Notion page path ends with its title and a 32-character id:
  # "/Malus-domestica-1f2e…" or "/semisto-db/Pommier-1f2e…?pvs=4" → "Malus domestica".
  def self.name_from_notion_path(path)
    segment = path.to_s.split(/[?#]/).first.to_s.split("/").compact_blank.last.to_s
    segment = CGI.unescape(segment).sub(/-?\h{32}\z/, "").tr("-_", "  ").squish
    segment.match?(/\A\h{32}\z/) ? "" : segment.first(100)
  end

  private
    def species = PlantSpecies.reviewed

    def strata_counts = @strata_counts ||= species.group(:strata).count

    # The most edible species first: a visitor looks for something to pick.
    def month_list(field)
      scope = species.where(MONTH_SQL.fetch(field), @today.month)
      sample = scope.includes(:common_names)
                    .order(Arel.sql("plant_species.edible_rating DESC NULLS LAST, lower(plant_species.latin_name)"))
                    .limit(MONTH_SAMPLE)
      { count: scope.count, names: sample.map { |plant| display_name(plant) } }
    end

    # The common name in the page's language, else in French, else the latin name.
    def display_name(plant)
      names = plant.common_names.to_a
      (names.find { _1.language == @locale } || names.find { _1.language == "fr" })&.name.presence || plant.latin_name
    end
end

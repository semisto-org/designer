# Who could hold a place a guild still lacks: a nitrogen fixer beside the
# apple, a shrub, something low that covers the soil. For each role, the
# species of the map's palette and of the catalogue that suit the place, the
# best first, each with one line that says why and where that comes from.
#
# A role is never guessed: it is the stratum or the service the catalogue
# gives the species (`field`), with its provenance. What is known to be wrong
# here (invasive in the country, less hardy than the zone, toxic for whom the
# sheet keeps away: PlantFit::Site#excluded_by) is never offered; asked for by
# its name, it is shown with the reason and cannot be taken.
#
# Light is not judged here: it depends on the spot. The 3D reads it in the
# June sun at the year shown (relief/guild), an AI must say it has not.
#
#   GuildOffers.new(map, user:).roles["nitrogen"]  # => [Offer, …]
#   GuildOffers.new(map, user:).search("fixatrice") # => { role: "nitrogen", offers: [...] }
class GuildOffers
  # The places of a guild, in the order one fills them.
  ROLES = %w[tree nitrogen shrub herb ground climber].freeze
  # What one may also ask for by its name.
  ASKED = (ROLES + %w[mulch mellifere]).freeze
  STRATA = { "tree" => %w[canopy sub_canopy], "shrub" => %w[shrub], "herb" => %w[herbaceous], "ground" => %w[ground_cover], "climber" => %w[vine] }.freeze
  SERVICES = { "nitrogen" => %w[nitrogen], "mulch" => %w[organic-matter minerals], "mellifere" => %w[mellifere] }.freeze
  # Words people use for a role, French and Dutch, whatever language the page
  # is in; three letters are enough (« fixa »).
  WORDS = {
    "nitrogen" => [ "fixatrice d azote", "fixateur d azote", "azote", "support", "soutien", "plante de service", "engrais vert", "legumineuse",
                    "stikstofbinder", "stikstof", "stikstofbindend", "steunplant", "groenbemester", "vlinderbloemige", "nitrogen fixer" ],
    "tree" => [ "arbre", "arbre fruitier", "fruitier", "boom", "fruitboom", "bomen" ],
    "shrub" => [ "arbuste", "arbuste a petits fruits", "petits fruits", "buisson", "struik", "heester", "bessenstruik", "kleinfruit" ],
    "herb" => [ "vivace", "herbacee", "plante vivace", "vaste plant", "kruidachtige", "kruid" ],
    "ground" => [ "couvre sol", "tapissante", "bodembedekker", "bodembedekkers", "grondbedekker" ],
    "climber" => [ "grimpante", "plante grimpante", "liane", "klimplant", "klimmer", "liaan" ],
    "mulch" => [ "paillage", "mulch", "biomasse", "accumulatrice", "mulchplant", "biomassa", "mulchmateriaal" ],
    "mellifere" => [ "mellifere", "abeilles", "pollinisateurs", "bijenplant", "bijen", "drachtplant" ]
  }.freeze
  PER_ROLE = 8
  POOL = 80
  FOUND = 8

  # `avoid`: why a known fact rules it out here (only when asked for by name).
  Offer = Data.define(:item, :role, :fit, :avoid, :chosen) do
    def species = item.species

    # What the role rests on in its sheet.
    def field = GuildOffers::SERVICES.key?(role) ? "eco_services" : "strata"

    def source
      row = role && species.provenance_for(field)
      # A species without a stratum of its own takes its type's.
      row ||= species.provenance_for("plant_type") if field == "strata"
      row && { name: I18n.t("plants.sources.#{row.source}", default: row.source.humanize), verified: row.status == "sourced" }
    end

    # One line: what it does there, and what makes it at home here.
    def why = [ helps, at_home ].compact.join(" · ").upcase_first

    def as_json(*)
      { item: item.as_json(prices: false), growth: PlantGrowth.inputs(strata: item.effective_strata, species:, variety: item.variety),
        role:, why:, source:, avoid: avoid && I18n.t("relief_guild.avoid.#{avoid}"), chosen: }
    end

    private
      def helps
        key = GuildOffers.helps_of(species, role)
        key && I18n.t("relief_guild.helps.#{key}")
      end

      # The first thing the site says and the sheet agrees with; else that it grows wild here.
      def at_home
        good = fit&.criteria&.find { _1.status == "fits" && _1.key != "hardiness" && _1.key != "exposure" }
        return I18n.t("relief_guild.home.#{good.key}.#{(Array(good.site) & known(good.field)).first || Array(good.site).first}", default: nil) if good
        I18n.t("relief_guild.home.native") if species.native_countries.include?(item.map&.country_code)
      end

      def known(field) = Array(species.public_send(field))
  end

  # What the species does in this role, from its sheet and nothing else.
  def self.helps_of(species, role)
    services = species.eco_services
    fruit = species.edible_parts.include?("fruit") && species.edible_rating.to_i >= 3
    case role
    when "nitrogen" then "nitrogen" if services.include?("nitrogen")
    when "ground" then fruit ? "ground_fruit" : "ground"
    when "climber" then fruit ? "climber_fruit" : "climber"
    when "shrub" then fruit ? "shrub_fruit" : "shrub"
    when "tree" then fruit ? "tree_fruit" : "tree"
    when "mulch", "herb"
      if services.include?("organic-matter") then "mulch"
      elsif services.include?("minerals") then "minerals"
      elsif services.include?("mellifere") then "mellifere"
      elsif role == "herb" then "herb"
      end
    when "mellifere" then "mellifere" if services.include?("mellifere")
    end
  end

  # The role a word asks for, or nil: the beginning of one of its names.
  def self.role_for(text)
    asked = PlantSpecies.normalize_name(text).tr("-'’", " ").squish.delete_suffix("s")
    return if asked.length < 3
    WORDS.find { |_, words| words.any? { |word| word.start_with?(asked) || word.split.any? { |part| part.length > 3 && part.start_with?(asked) } } }&.first
  end

  def self.holds?(species, role)
    return (species.eco_services & SERVICES[role]).any? if SERVICES.key?(role)
    STRATA.fetch(role).include?(species.default_strata) && !(role == "shrub" && species.nitrogen_fixer?)
  end

  attr_reader :map, :user

  def initialize(map, user: nil)
    @map = map
    @user = user
  end

  def roles = @roles ||= ROLES.index_with { offers(_1) }

  # The species that hold `role` here, the best first; `without`: ids already there.
  def offers(role, limit: PER_ROLE, without: [])
    pool = candidates(role).where.not(id: without).limit(POOL).to_a
    pool |= palette.map(&:species).reject { without.include?(_1.id) }
    pool.select { self.class.holds?(_1, role) && !site.excluded_by(_1) }.map { |species| [ species, site.fit(species) ] }
      .reject { |_, fit| fit.tier == "misfits" }
      .sort_by { |species, fit| [ fit.rank, chosen[species.id] ? 0 : 1, *worth(species, role), species.latin_name ] }
      .first(limit).map { |species, fit| offer(species, role, fit) }
  end

  # What a word finds: those that hold the role it names (« fixatrice »), and
  # the species and cultivars of that name, those to avoid here at the end
  # with their reason.
  def search(text)
    asked = text.to_s.squish.first(60)
    return { role: nil, offers: [] } if asked.length < 2
    role = self.class.role_for(asked)
    of_role = role ? offers(role, limit: FOUND - 2) : []
    named = named_like(asked).reject { |found| of_role.any? { _1.species.id == found.species.id } }
    { role:, offers: (of_role + named).first(FOUND) }
  end

  def as_json(*) = { roles: roles.transform_values { |list| list.map(&:as_json) }, poorSoil: site.poor_soil_plants.present? }

  private
    def site = @site ||= PlantFit::Site.new(map)

    def palette = @palette ||= map.palette_items.includes(species: %i[common_names field_sources], variety: %i[common_names species]).to_a

    # { species id => its line of the palette }
    def chosen = @chosen ||= palette.reject(&:variety_name).group_by(&:species_id).transform_values { |items| items.min_by { _1.variety_id ? 1 : 0 } }

    def candidates(role)
      scope = PlantSpecies.reviewed.includes(:common_names, :field_sources)
      return scope.where("plant_species.eco_services && ARRAY[?]::varchar[]", SERVICES[role]) if SERVICES.key?(role)
      scope = scope.where("#{PlantSearch::STRATA_SQL} IN (?)", STRATA.fetch(role))
      # The best to eat first: the pool is only part of the catalogue.
      scope.order(Arel.sql("plant_species.edible_rating DESC NULLS LAST"), :id)
    end

    # Between two that suit the place equally: what feeds the soil, what one
    # eats, what is at home here.
    def worth(species, role)
      size = { "shrub" => 0, "sub_canopy" => 1, "canopy" => 2, "herbaceous" => 3, "ground_cover" => 4 }
      feeds = role == "herb" ? (species.eco_services & SERVICES["mulch"]).size : 0
      [ role == "nitrogen" ? size.fetch(species.default_strata, 5) : 0, -feeds, -species.edible_rating.to_i, species.native_countries.include?(map.country_code) ? 0 : 1 ]
    end

    def offer(species, role, fit = site.fit(species), variety: nil)
      own = variety ? palette.find { _1.variety_id == variety.id } : chosen[species.id]
      Offer.new(item: own || PaletteItem.new(map:, species:, variety:), role:, fit:, avoid: site.excluded_by(species), chosen: own.present?)
    end

    # The role a species found by its name holds best: what its line speaks of.
    def role_of(species) = (ROLES - %w[nitrogen]).unshift("nitrogen").find { self.class.holds?(species, _1) }

    def named_like(text)
      species = PlantSpecies.matching(text).where(id: PlantSpecies.visible_to(user).select(:id)).includes(:common_names, :field_sources).alphabetical.limit(FOUND).to_a
      cultivars = PlantVariety.named_in(species, text, limit: 2)
      species.flat_map do |one|
        [ offer(one, role_of(one)), *cultivars.fetch(one.id, []).map { offer(one, role_of(one), variety: _1) } ]
      end.sort_by.with_index { |found, i| [ found.avoid ? 1 : 0, starts?(found, text) ? 0 : 1, found.chosen ? 0 : 1, i ] }
    end

    def starts?(found, text)
      asked = PlantSpecies.normalize_name(text)
      [ found.item.display_name, found.item.latin_name ].any? { PlantSpecies.normalize_name(_1).start_with?(asked) }
    end
end

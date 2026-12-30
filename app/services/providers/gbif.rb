# Checks a latin name against the GBIF Backbone Taxonomy (CC0), before a
# person adds a species the catalogue lacks: it catches typos (« Salvia
# nemorossa »), outdated names (« Stipa tenuissima » is now « Nassella
# tenuissima ») and names that are not a species at all (« Rosa », « Choux
# bizarre »), so the catalogue does not fill up with duplicates.
#
#   gbif = Providers::Gbif.build
#   gbif.available?                   # false when GBIF_PROVIDER=none
#   gbif.match("Stipa tenuissima")    # => Match (status "synonym", accepted_name "Nassella tenuissima")
#   gbif.common_names(8344835)        # => [CommonName("Basilic camphré", "fr", ["Catalogue of Life"]), …]
#
# Match#status:
# - "accepted": the name is the accepted name of a species (or below);
# - "synonym":  GBIF knows it, under another accepted name (`accepted_name`);
# - "fuzzy":    GBIF read it as another spelling (`name`);
# - "unknown":  no species matches (a genus, a cultivar name, a typo too far).
#
# Raises Providers::Gbif::Unavailable (timeout, error) rather than answering
# « unknown », so the interface says it could not check instead of « no ».
#
# Configured by ENV:
# - GBIF_PROVIDER: gbif (default) | none
module Providers
  class Gbif
    class Unavailable < StandardError; end

    Match = Data.define(:status, :name, :accepted_name, :family, :key, :rank) do
      # The name to keep in the catalogue: the accepted one when GBIF knows it.
      def suggested_name = accepted_name || name

      def as_json(*)
        { status:, name:, acceptedName: accepted_name, suggestedName: suggested_name, family:, key:, rank:,
          url: key && "https://www.gbif.org/species/#{key}" }
      end
    end

    # A vernacular name in one language (ISO 639-1, as PlantCommonName
    # stores it), with the datasets GBIF has it from.
    CommonName = Data.define(:name, :language, :sources) do
      def as_json(*) = { name:, language:, sources: }
    end

    MATCH_URL = "https://api.gbif.org/v1/species/match".freeze
    VERNACULAR_URL = "https://api.gbif.org/v1/species/%d/vernacularNames".freeze
    # GBIF tags vernacular names in ISO 639-3 (« fra »); the catalogue keeps
    # ISO 639-1 (« fr »). The languages of Europe, where Terranova grows.
    LANGUAGES = {
      "fra" => "fr", "nld" => "nl", "deu" => "de", "eng" => "en", "ita" => "it", "spa" => "es", "por" => "pt",
      "cat" => "ca", "eus" => "eu", "glg" => "gl", "ltz" => "lb", "dan" => "da", "swe" => "sv", "nor" => "no",
      "nob" => "nb", "nno" => "nn", "fin" => "fi", "est" => "et", "lav" => "lv", "lit" => "lt", "pol" => "pl",
      "ces" => "cs", "slk" => "sk", "slv" => "sl", "hrv" => "hr", "srp" => "sr", "bos" => "bs", "hun" => "hu",
      "ron" => "ro", "bul" => "bg", "ell" => "el", "gle" => "ga", "cym" => "cy", "isl" => "is", "mlt" => "mt",
      "ukr" => "uk", "rus" => "ru", "bre" => "br", "oci" => "oc", "cos" => "co", "wln" => "wa", "fry" => "fy"
    }.freeze
    VERNACULAR_CACHE = "gbif-vernacular-2".freeze
    SPECIES_RANKS = %w[SPECIES SUBSPECIES VARIETY FORM].freeze
    OPEN_TIMEOUT = 3
    TIMEOUT = 8
    USER_AGENT = "SemistoTerranova/1.0 (+https://terranova.semisto.org; hello@semisto.org)".freeze

    def self.build(env = ENV)
      new(available: env.fetch("GBIF_PROVIDER", "gbif").to_s.strip.downcase == "gbif")
    end

    def initialize(available: true, connection: nil)
      @available = available
      @connection = connection
    end

    def available? = @available

    def match(latin_name)
      raise Unavailable, "not configured" unless available?

      query = latin_name.to_s.squish
      return Match.new(status: "unknown", name: nil, accepted_name: nil, family: nil, key: nil, rank: nil) if query.length < 3

      Rails.cache.fetch([ "gbif-match", query.downcase ], expires_in: 30.days) { lookup(query) }
    end

    # What a former call already learnt, without asking GBIF again: nil when it
    # was never asked (or too long ago). For a list of species.
    def known_match(latin_name) = Rails.cache.read([ "gbif-match", latin_name.to_s.squish.downcase ])
    def known_common_names(key) = key.presence && Rails.cache.read([ VERNACULAR_CACHE, key.to_i ])

    # The vernacular names GBIF holds for a species (its accepted key), in
    # the languages of Europe, most cited first. The same name from several
    # datasets comes once, with all of them as sources.
    def common_names(key)
      raise Unavailable, "not configured" unless available?
      return [] if key.blank?

      Rails.cache.fetch([ VERNACULAR_CACHE, key.to_i ], expires_in: 30.days) { lookup_common_names(key.to_i) }
    end

    # The name as a gardener writes it: GBIF's canonical name drops the hybrid
    # sign, which its scientific name keeps (« Hamamelis × intermedia Rehder »).
    def self.display_name(canonical, scientific)
      return canonical if canonical.blank? || scientific.to_s.exclude?("×")
      genus, *rest = canonical.split(" ")
      scientific.start_with?("× ") ? "× #{canonical}" : [ genus, "×", *rest ].join(" ")
    end

    private
      def lookup(query)
        data = get_json(MATCH_URL, name: query, kingdom: "Plantae", verbose: false)
        rank = data["rank"].to_s
        if %w[NONE HIGHERRANK].include?(data["matchType"]) || !SPECIES_RANKS.include?(rank)
          return Match.new(status: "unknown", name: nil, accepted_name: nil, family: nil, key: nil, rank: rank.presence)
        end

        name = self.class.display_name(data["canonicalName"], data["scientificName"])
        synonym = data["status"] == "SYNONYM" && data["species"].present? && data["species"] != data["canonicalName"]
        status = if synonym then "synonym"
        elsif data["matchType"] == "FUZZY" then "fuzzy"
        else "accepted"
        end
        accepted = synonym ? data["species"] : nil
        Match.new(status:, name:, accepted_name: accepted, family: data["family"].presence,
                  key: synonym ? data["acceptedUsageKey"] || data["speciesKey"] : data["usageKey"], rank:)
      end

      def lookup_common_names(key)
        rows = get_json(format(VERNACULAR_URL, key), limit: 1000).fetch("results", [])
        rows.flat_map do |row|
          language = LANGUAGES[row["language"].to_s.downcase] or next []
          # Some datasets put all their names in one cell (« Ail fistuleux, Ciboule »).
          row["vernacularName"].to_s.split(/[,;]/).map(&:squish).compact_blank
            .map { |name| [ language, name, row["source"].to_s.squish.presence ] }
        end.group_by { |language, name, _| [ language, name.downcase ] }.map do |(language, _), group|
          CommonName.new(name: group.first[1], language:, sources: group.filter_map(&:third).uniq)
        end.sort_by.with_index { |n, i| [ -n.sources.size, i ] }
      end

      def get_json(url, params)
        response = connection.get(url, params)
        raise Unavailable, "HTTP #{response.status}" unless response.success?

        JSON.parse(response.body)
      rescue JSON::ParserError
        raise Unavailable, "garbled answer"
      rescue Faraday::Error => error
        raise Unavailable, error.class.name
      end

      def connection
        @connection ||= Faraday.new(request: { open_timeout: OPEN_TIMEOUT, timeout: TIMEOUT }) do |f|
          f.headers["User-Agent"] = USER_AGENT
        end
      end
  end
end

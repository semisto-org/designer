module Catalog
  # What the pages say of each value of a proposed species, set against the
  # sheet: the ones Jev read (Catalog::ValueCheck, PlantValueCheck) and, for
  # the common names, GBIF's (once `gbif!` asked it, cached 30 days).
  #
  # `relation`:
  # - "same":    the page says what the sheet says;
  # - "part":    it says some of it, and nothing else;
  # - "adds":    it says more, or answers a field the sheet leaves empty;
  # - "differs": it says something else.
  #
  # `state` of a field, from its evidence:
  # - "decide":  a page that may be cited adds or differs, or the value is
  #              unlike the catalogue's neighbours: a person settles it;
  # - "ok" / "partly": a citable page says so, in full or in part;
  # - "cross":   only PFAF says so (it never becomes a source);
  # - "open":    nobody says.
  class ReviewEvidence
    # Enough neighbours, and enough of them alike, to be worth a remark.
    MIN_NEIGHBOURS = 3
    NEIGHBOUR_SHARE = 0.7

    attr_reader :species

    def initialize(species, neighbours: nil)
      @species = species
      @neighbours = neighbours
    end

    # Asks GBIF about this species: its name and its common names. Raises
    # Providers::Gbif::Unavailable.
    def gbif!
      @for = @naming = nil
      match = gbif.match(species.latin_name)
      if match.status == "accepted" && match.name == species.latin_name && species.gbif_key.nil?
        species.update!(gbif_key: match.key, family: match.family)
      end
      gbif.common_names(species.gbif_key || match.key)
    end

    # What GBIF says of the latin name, and the species of the catalogue that
    # already has the name it suggests; nil while it was not asked.
    def naming
      @naming ||= gbif.known_match(species.latin_name)&.then do |match|
        suggested = match.suggested_name unless match.suggested_name == species.latin_name
        twin = PlantSpecies.reviewed.where.not(id: species.id).find_by_latin_name(suggested) if suggested
        { status: match.status, suggestedName: suggested, family: match.family, key: match.key,
          existing: twin && { id: twin.id, latinName: twin.latin_name, commonName: twin.common_name } }
      end
    end

    # A name GBIF does not take as it is: the reviewer says what to do with it.
    def doubtful_name? = naming.present? && (naming[:status] != "accepted" || naming[:suggestedName].present?)

    def for(field)
      @for ||= {}
      return @for[field] ||= vernacular(field) if ReviewFields::NAME_LANGUAGES.key?(field)
      @for[field] ||= Array(checks[field]&.page_findings).map do |f|
        {
          page: f["page"], source: f["source"], url: f["url"], value: f["value"], excerpt: f["excerpt"],
          citable: !PlantSource.cross_check_only?(f["source"]), relation: relation(field, f["value"])
        }
      end
    end

    def state(field)
      citable, crossed = self.for(field).partition { _1[:citable] }
      relations = citable.map { _1[:relation] }
      return "decide" if warning(field) || relations.intersect?(%w[adds differs])
      return "ok" if relations.include?("same")
      return "partly" if relations.include?("part")
      crossed.any? { confirms?(field, _1[:value]) } ? "cross" : "open"
    end

    # The page to cite for the value the sheet has, or nil.
    def confirming(field)
      check = checks[field]
      if check&.verdict == "confirmed" && !PlantSource.cross_check_only?(check.source)
        return { source: check.source, url: check.url, excerpt: check.excerpt }
      end
      self.for(field).find { _1[:citable] && _1[:relation] == "same" }&.slice(:source, :url, :excerpt)
    end

    def cross_checked(field) = self.for(field).find { !_1[:citable] && confirms?(field, _1[:value]) }&.dig(:source)

    # A strata unlike the one of the other species of its genus with the same
    # habit: { value:, count:, genus: }.
    def warning(field)
      return unless field == "strata" && species.strata.present? && species.genus_id
      counts = (@neighbours || self.class.neighbours([ species ]))[[ species.genus_id, species.plant_type ]].to_h
      total = counts.values.sum
      value, count = counts.max_by(&:last)
      return if total < MIN_NEIGHBOURS || count < NEIGHBOUR_SHARE * total || value == species.strata
      { value:, count:, genus: species.genus&.latin_name }
    end

    def to_decide = ReviewFields.names.select { state(_1) == "decide" }

    # { [genus, habit] => { strata => number of species } } of the catalogue.
    def self.neighbours(species)
      PlantSpecies.reviewed.where(genus_id: species.map(&:genus_id).compact.uniq).where.not(strata: nil)
                  .group(:genus_id, :plant_type, :strata).count
                  .each_with_object({}) { |((genus, habit, strata), n), all| (all[[ genus, habit ]] ||= {})[strata] = n }
    end

    private
      MAX_NAMES = 3

      def gbif = @gbif ||= Providers::Gbif.build

      # The names GBIF knows in the field's language: ours when it is one of
      # them, else the most cited ones.
      def vernacular(field)
        language = ReviewFields::NAME_LANGUAGES.fetch(field)
        key = species.gbif_key || gbif.known_match(species.latin_name)&.key
        names = Array(gbif.known_common_names(key)).select { _1.language == language }
        ours = ReviewFields.value(species, field)
        same = names.find { _1.name.casecmp?(ours) } if ours
        (same ? [ same ] : names.first(MAX_NAMES)).map do |name|
          { page: "gbif", source: "gbif", url: "https://www.gbif.org/species/#{key}", value: name.name, note: brief(name.sources),
            excerpt: nil, citable: true, relation: same ? "same" : ours ? "differs" : "adds" }
        end
      end

      # GBIF's datasets have long titles: the two shortest, and how many more.
      def brief(sources)
        shown = sources.min_by(2, &:length)
        [ shown.join(", "), ("+#{sources.size - shown.size}" if sources.size > shown.size) ].compact.join(" ")
      end

      def checks = @checks ||= species.value_checks.index_by(&:field)

      def relation(field, theirs)
        ours = ReviewFields.value(species, field)
        return "adds" if ours.blank?
        if ValueCheck::LISTS.key?(field)
          return "adds" if (Array(theirs) - ours).any?
          return (ours - Array(theirs)).empty? ? "same" : "part"
        end
        ValueCheck.same?(field, ours, theirs) ? "same" : "differs"
      end

      def confirms?(field, theirs)
        ours = ReviewFields.value(species, field)
        return false if ours.blank?
        ValueCheck::LISTS.key?(field) ? (ours - Array(theirs)).empty? : ValueCheck.same?(field, ours, theirs)
      end
  end
end

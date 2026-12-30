module Catalog
  # Puts a reviewed species into the shared catalogue, with what its reviewer
  # decided (ReviewDecisions) and where each value comes from:
  # - a value they took or wrote from a page becomes « sourced » from it, with
  #   the passage when it may be quoted; one they saw outdoors is « observed »;
  # - a value a citable page confirms becomes « sourced » from that page,
  #   whether they stopped on it or not;
  # - one only PFAF confirms keeps its source, « recoupée avec PFAF »;
  # - everything else stays « to verify », published as it is.
  #
  # Raises ReviewDecisions::Invalid when a decision cannot be applied; nothing
  # is written then.
  class ReviewPublisher
    def initialize(species, reviewer:, decisions: {})
      @species = species
      @reviewer = reviewer
      @decisions = decisions.is_a?(ReviewDecisions) ? decisions : ReviewDecisions.new(decisions, strict: true)
      @evidence = ReviewEvidence.new(species)
    end

    # The species now in the catalogue: this one, or the one it was merged into.
    def call
      species = PlantSpecies.transaction { @decisions.merge? ? merge! : publish! }
      if @decisions.photos["add"].present?
        PlantPhotoImportJob.perform_later(species.id, @decisions.photos["add"])
      end
      species
    end

    private
      attr_reader :species

      def publish!
        rename! if @decisions.rename?
        provenance = @decisions.fields.to_h { |field, decision| [ field, apply(field, decision) ] }
        species.assign_attributes(review_status: "reviewed", reviewed_by: @reviewer, reviewed_at: Time.current)
        species.save!
        record(provenance)
        sort_photos!
        species
      rescue ActiveRecord::RecordInvalid, ActiveRecord::RecordNotUnique
        raise ReviewDecisions::Invalid.new(:value)
      end

      # --- Name ------------------------------------------------------------------

      def rename!
        name = PlantSpecies.normalize_value_for(:latin_name, @decisions.naming["to"])
        return if name == species.latin_name
        taken = PlantSpecies.find_by_latin_name(name)
        raise ReviewDecisions::Invalid.new(:name_taken) if taken && taken.id != species.id

        # The name it had still finds it.
        former = [ *names("la"), species.latin_name ].reject { _1.casecmp?(name) }
        species.latin_name = name
        species.genus = PlantGenus.for_latin_name(name)
        match = gbif_match(name)
        species.assign_attributes(gbif_key: match&.key, family: match&.family || species.family)
        species.replace_common_names!(former, language: "la")
      end

      def gbif_match(name)
        match = Providers::Gbif.build.match(name)
        match if match.status == "accepted" && match.name == name
      rescue Providers::Gbif::Unavailable
        nil
      end

      # --- Values ----------------------------------------------------------------

      # Writes one decision; returns the provenance to record, or nil when the
      # value keeps the one it has.
      def apply(field, decision)
        value = decision["value"]
        unchanged = same_value?(value, ReviewFields.value(species, field))
        return if decision["how"] == "keep" && unchanged

        write(field, value)
        page = decision["page"]
        return { source: "semisto", status: "to_verify" } if page.nil? || (decision["how"] == "take" && beyond?(field, page, value))
        found = @evidence.for(field).find { _1[:page] == page }
        source = ReviewDecisions::SOURCES.fetch(page)
        { source:, status: "sourced", license: PlantSource.default_license(source), url: decision["url"] || found&.dig(:url),
          excerpt: decision["excerpt"] || (found&.dig(:excerpt) if decision["how"] == "take") }
      end

      # « Les deux listes réunies »: the page does not say all of it.
      def beyond?(field, page, value)
        said = @evidence.for(field).find { _1[:page] == page }
        said && ReviewFields.list?(field) && (Array(value) - Array(said[:value])).any?
      end

      def same_value?(one, other)
        one.is_a?(Array) || other.is_a?(Array) ? Array(one).map(&:to_s).sort == Array(other).map(&:to_s).sort : one == other
      end

      def write(field, value)
        if (language = ReviewFields::NAME_LANGUAGES[field])
          # The chosen name comes first, the others stay as synonyms.
          return species.replace_common_names!([ value, *names(language) ], language:) if value.present?
          return species.replace_common_names!([], language:)
        end
        species.public_send(:"#{field}=", value)
        # The coldest winter it stands follows its zone.
        species.min_temperature_c = value && PlantVocabulary.min_temperature_for_zone(value) if field == "hardiness_zone"
      end

      def names(language) = species.common_names.select { _1.language == language }.map(&:name)

      def record(provenance)
        provenance.compact.each do |field, source|
          fields = field == "hardiness_zone" ? [ field, "min_temperature_c" ] : [ field ]
          species.record_provenance!(fields, **source)
        end
        ReviewFields.names.each do |field|
          next if provenance[field] || !species.field_value_present?(field)
          if (page = @evidence.confirming(field))
            species.record_provenance!([ field ], status: "sourced", license: PlantSource.default_license(page[:source]), **page)
          elsif (source = @evidence.cross_checked(field))
            species.mark_cross_checked!(field, source, fallback: "user")
          end
        end
      end

      # --- Photos ----------------------------------------------------------------

      def sort_photos!
        choice = @decisions.photos
        return if choice.except("add").empty?
        photos = species.all_photos.order(:position, :id).to_a
        photos.each { |photo| photo.hidden = true if Array(choice["out"]).include?(photo.id) }
        photos.sort_by.with_index { |photo, i| [ photo.id == choice["main"] ? 0 : 1, i ] }
              .each_with_index { |photo, position| photo.update!(position:) }
        species.photos.reset
      end

      # --- Duplicate -------------------------------------------------------------

      # Folds the sheet into the one the catalogue has, value by value: the one
      # kept, this one's, or both lists together. What the kept sheet leaves
      # empty is filled from this one.
      def merge!
        target = PlantSpecies.reviewed.find_by(id: @decisions.naming["target_id"])
        raise ReviewDecisions::Invalid.new(:no_target) if target.nil? || target.id == species.id

        ReviewFields.names.each do |field|
          mine, kept = ReviewFields.value(species, field), ReviewFields.value(target, field)
          next if mine.blank? || same_value?(mine, kept)
          pick = @decisions.merge[field] || (kept.blank? ? "this" : "kept")
          fold(field, target, pick, mine, kept) unless pick == "kept"
        end
        target.save!
        SpeciesMerge.new(species, target).call
        target.reload
      end

      def fold(field, target, pick, mine, kept)
        own = species.provenance_for(field)
        both = pick == "both" && ReviewFields.list?(field) && kept.present?
        if (language = ReviewFields::NAME_LANGUAGES[field])
          target.replace_common_names!([ mine, *target.common_names.select { _1.language == language }.map(&:name) ], language:)
        else
          target.min_temperature_c = species.min_temperature_c if field == "hardiness_zone"
          target.update!(field => both ? kept | mine : mine)
        end
        source = if both || own.nil? then { source: "semisto", status: "to_verify" }
        else own.slice(:source, :upstream_source, :license, :url, :excerpt, :status).symbolize_keys
        end
        target.record_provenance!([ field ], **source)
      end
  end
end

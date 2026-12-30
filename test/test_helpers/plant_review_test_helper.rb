# A proposed species as Jev left it after reading its pages, for the tests of
# the catalogue review.
module PlantReviewTestHelper
  WIKIPEDIA = "https://en.wikipedia.org/wiki/Salvia_nemorosa".freeze

  def proposed_species(latin_name = "Salvia nemorosa", values: {}, names: [], **attributes)
    species = PlantSpecies.create!(latin_name:, review_status: "proposed", **attributes)
    Catalog::SpeciesWriter.new(source: "terranova", status: "to_verify").write(species, values, common_names: names)
    species.reload
  end

  # `findings`: { "wikipedia_en" => value, "pfaf" => value } for one field.
  def page_says(species, field, verdict:, **findings)
    rows = findings.map do |page, value|
      source = page.to_s.start_with?("wikipedia") ? "wikipedia" : page.to_s
      { page: page.to_s, source:, url: source == "pfaf" ? "https://pfaf.org/x" : WIKIPEDIA, value:, confidence: 0.9,
        excerpt: source == "pfaf" ? nil : "What the page says of #{field}." }
    end
    best = rows.first
    species.update_columns(values_checked_at: Time.current)
    species.value_checks.create!(field:, verdict:, findings: rows, source: best[:source], url: best[:url], source_value: best[:value], excerpt: best[:excerpt])
    species.value_checks.reset
  end
end

# What the open pages say about one value of a proposed species, as Jev read
# them (Catalog::ValueCheck): « confirmed », « partial » (a list or months the
# pages confirm in part), « contradicted » (a page states `source_value`
# instead), « suggested » (the sheet says nothing, a page does) or « unknown »
# (no page says). `findings` keeps what every page says, one entry a page. `excerpt` is the sentence that
# proves it, kept only for pages that may be quoted (Wikipédia, never PFAF).
class PlantValueCheck < ApplicationRecord
  VERDICTS = %w[confirmed partial contradicted suggested unknown].freeze

  belongs_to :species, class_name: "PlantSpecies", inverse_of: :value_checks

  validates :field, presence: true, uniqueness: { scope: :species_id }
  validates :verdict, inclusion: { in: VERDICTS }

  # [{ "page", "source", "url", "value", "confidence", "excerpt" }]. A check made
  # before the pages were kept one by one only has the one that won.
  def page_findings
    return findings if findings.present?
    return [] if source.blank? || source_value.nil?
    page = source == "wikipedia" ? "wikipedia_#{url.to_s[%r{//(en|fr)\.}, 1] || 'en'}" : source
    [ { "page" => page, "source" => source, "url" => url, "value" => source_value, "confidence" => confidence, "excerpt" => excerpt } ]
  end

  def as_json(*)
    { field:, verdict:, sourceValue: source_value, confidence:, source:, url:, excerpt:,
      # PFAF only cross-checks: the reviewer cannot take its value.
      citable: !PlantSource.cross_check_only?(source) }
  end
end

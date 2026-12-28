# A frozen version of an offer (V1, V2…): the inputs, the map's measures
# and the budget as they were when the team saved it. Only its status and
# note change afterwards.
class OfferVersion < ApplicationRecord
  include MapActivity
  map_activity :offer

  STATUSES = %w[saved sent accepted declined].freeze

  belongs_to :offer
  belongs_to :created_by, class_name: "User", optional: true

  # For the live hint (MapActivity).
  delegate :map_id, to: :offer, allow_nil: true

  validates :number, numericality: { only_integer: true, greater_than: 0 }, uniqueness: { scope: :offer_id }
  validates :status, inclusion: { in: STATUSES }
  validates :note, length: { maximum: 200 }

  normalizes :note, with: ->(n) { n.to_s.squish.presence }

  def label = "V#{number}"

  def multiple_formulas? = Array(formulas).size > 1

  # Every formula as it was saved: [{ "key", "name", "recommended",
  # "inputs", "measures", "result" }], the version's own first; one entry
  # (its own numbers) for a version with one formula.
  def formulas_with_numbers
    own = { "inputs" => inputs, "measures" => measures, "result" => result }
    return [ own.merge("key" => Offer::Formulas::MAIN, "name" => nil, "recommended" => false) ] unless multiple_formulas?
    formulas.map { _1["key"] == Offer::Formulas::MAIN ? _1.merge(own) : _1 }
  end

  # What « Repartir de cette version » puts back: every formula's name and
  # pricing (the map's measures are read live again).
  def formulas_to_restore
    return [] unless multiple_formulas?
    formulas.map { _1.except("measures", "result") }
  end

  # For the list of versions: each formula's name and total.
  def formulas_summary
    return [] unless multiple_formulas?
    formulas_with_numbers.map do |entry|
      { key: entry["key"], name: entry["name"], recommended: entry["recommended"] == true,
        totalTvac: entry.dig("result", "totals", "total_tvac"), totalMaxTvac: entry.dig("result", "totals", "total_max_tvac") }
    end
  end
end

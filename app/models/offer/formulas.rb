class Offer
  # Two or three formulas in one offer, for the client to choose from
  # (Michael, 2026-12-28, after ULB-Le Domaine chose between « Design »,
  # « Design plus » and « Co-design »).
  #
  # `offers.formulas` is empty for an offer with one formula. Otherwise it
  # lists every formula in order: the first is the offer itself
  # ({ "key" => "main", "name" => …, "recommended" => … }, its pricing is
  # `inputs`), each other one carries its own inputs. Every formula has its
  # whole pricing; the document (letter, blocks) lives in the main inputs
  # only, one for all.
  module Formulas
    extend ActiveSupport::Concern

    MAIN = "main"
    MAX = 3
    NAME_MAX = 40

    included do
      validate :formulas_well_formed
    end

    def multiple_formulas? = formula_entries.size > 1

    def formulas=(value)
      @formula_cache = nil
      super
    end

    # Every formula, the offer's own first: [{ "key", "name", "recommended" }].
    def formula_entries
      list = Array(self[:formulas]).select { _1.is_a?(Hash) && _1["key"].present? }
      return [ { "key" => MAIN, "name" => nil, "recommended" => false } ] if list.size < 2
      list.map { _1.slice("key", "name", "recommended") }
    end

    def formula?(key) = formula_entries.any? { _1["key"] == key.to_s }

    def formula_entry(key) = formula_entries.find { _1["key"] == key.to_s }

    def formula_name(key) = formula_entry(key)&.dig("name")

    def formula_inputs(key)
      return inputs if key.to_s == MAIN || key.blank?
      formula_cache(key)[:inputs]
    end

    def formula_measures(key)
      return measures if key.to_s == MAIN || key.blank?
      formula_cache(key)[:measures] ||= Measures.new(map, formula_inputs(key), pricing)
    end

    def formula_result(key)
      return result if key.to_s == MAIN || key.blank?
      formula_cache(key)[:result] ||= Estimator.new(formula_inputs(key), formula_measures(key), pricing).call
    end

    # The pricing of one formula: the offer's own, or another's.
    def set_formula_inputs(key, value)
      return self.inputs = value if key.to_s == MAIN || key.blank?
      raise ActiveRecord::RecordNotFound unless formula?(key)
      write_formulas(raw_formulas.map { _1["key"] == key.to_s ? _1.merge("inputs" => alternative_inputs(value)) : _1 })
    end

    # A new formula, copied from another (the team then changes what differs).
    # Returns its key, nil when the offer already has MAX.
    def add_formula(from: MAIN, name: nil)
      from = MAIN unless formula?(from)
      list = multiple_formulas? ? raw_formulas : [ { "key" => MAIN, "name" => default_formula_name(1), "recommended" => false } ]
      return nil if list.size >= MAX
      key = SecureRandom.alphanumeric(8).downcase
      name = clean_formula_name(name) || default_formula_name(list.size + 1)
      write_formulas(list + [ { "key" => key, "name" => name, "recommended" => false, "inputs" => alternative_inputs(formula_inputs(from)) } ])
      key
    end

    def rename_formula(key, name)
      name = clean_formula_name(name)
      return false unless name && multiple_formulas? && formula?(key)
      write_formulas(raw_formulas.map { _1["key"] == key.to_s ? _1.merge("name" => name) : _1 })
      true
    end

    # The formula the team puts forward (one at most); false: none.
    def recommend_formula(key, value = true)
      return false unless multiple_formulas? && formula?(key)
      write_formulas(raw_formulas.map { _1.merge("recommended" => _1["key"] == key.to_s ? value == true : (value == true ? false : _1["recommended"] == true)) })
      true
    end

    # Takes a formula out. Removing the offer's own one makes the next
    # formula the offer's own (its pricing becomes `inputs`, the document
    # stays). Back to one formula: the list empties.
    def remove_formula(key)
      return false unless multiple_formulas? && formula?(key)
      list = raw_formulas
      if key.to_s == MAIN
        heir = list.find { _1["key"] != MAIN }
        self.inputs = heir["inputs"].to_h.merge("document" => inputs["document"])
        list = list.reject { _1["key"] == heir["key"] }.map { _1["key"] == MAIN ? _1.merge("name" => heir["name"], "recommended" => heir["recommended"] == true) : _1 }
      else
        list = list.reject { _1["key"] == key.to_s }
      end
      write_formulas(list.size < 2 ? [] : list)
      true
    end

    # Every formula with its numbers, for the page, a version and the MCP.
    def formulas_with_numbers
      formula_entries.map do |entry|
        key = entry["key"]
        entry.merge("inputs" => formula_inputs(key), "measures" => formula_measures(key).to_h, "result" => formula_result(key))
      end
    end

    # What a version keeps: nothing for one formula; else every formula's
    # name, and the inputs, measures and budget of the others.
    def frozen_formulas
      return [] unless multiple_formulas?
      formulas_with_numbers.map { _1["key"] == MAIN ? _1.slice("key", "name", "recommended") : _1 }
    end

    # The short list the builder shows above the pricing.
    def formulas_summary
      return [] unless multiple_formulas?
      formula_entries.map do |entry|
        totals = formula_result(entry["key"])["totals"].to_h
        { key: entry["key"], name: entry["name"], recommended: entry["recommended"] == true,
          totalTvac: totals["total_tvac"], totalMaxTvac: totals["total_max_tvac"] }
      end
    end

    private
      def raw_formulas = Array(self[:formulas]).map(&:deep_dup)

      def write_formulas(list)
        @formula_cache = nil
        self[:formulas] = list
      end

      def formula_cache(key)
        @formula_cache ||= {}
        @formula_cache[key.to_s] ||= begin
          raw = raw_formulas.find { _1["key"] == key.to_s } or raise ActiveRecord::RecordNotFound
          { inputs: Inputs.normalize(raw["inputs"], pricing) }
        end
      end

      # Another formula's pricing: the document stays the offer's.
      def alternative_inputs(value) = Inputs.normalize(value, pricing).except("document")

      # The pricing changed: every formula's rates start again from it.
      def reprice_formulas
        return unless multiple_formulas?
        write_formulas(raw_formulas.map do |entry|
          next entry if entry["key"] == MAIN
          designers = entry.dig("inputs", "settings", "designers")
          entry.merge("inputs" => alternative_inputs(entry["inputs"].to_h.merge("settings" => { "designers" => designers })))
        end)
      end

      def clean_formula_name(name) = name.to_s.squish.first(NAME_MAX).presence

      def default_formula_name(number) = I18n.t("offers.formulas.default_name", number:)

      def formulas_well_formed
        list = Array(self[:formulas])
        return if list.empty?
        keys = list.map { _1.is_a?(Hash) ? _1["key"] : nil }
        valid = list.size.between?(2, MAX) && keys.first == MAIN && keys.compact.uniq.size == list.size &&
          list.count { _1["recommended"] == true } <= 1
        errors.add(:formulas, :invalid) unless valid
      end
  end
end

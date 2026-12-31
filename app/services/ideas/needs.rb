module Ideas
  # What one idea asks to buy: its plants not yet in the ground, those of its
  # hedges, and what they cost where the palette knows a price. The quantities
  # are PlantedQuantities' and HedgePlants', as on every other screen.
  #
  #   Ideas::Needs.new(map, variant).as_json
  #   # => { plants: 153, hedge_plants: 40, cost_cents: 12_400, without_price: 12 }
  class Needs
    def initialize(map, variant)
      @map = map
      @variant = variant
    end

    def as_json(*)
      { plants: plants.values.sum, hedge_plants:, cost_cents:, without_price: }
    end

    private
      attr_reader :map, :variant

      # { [species_id, variety_id] => still to buy }
      def plants
        @plants ||= quantities.by_key.transform_values { |slot| [ slot.planned - slot.planted, 0 ].max }.select { |_, count| count.positive? }
      end

      def quantities = @quantities ||= PlantedQuantities.for(map, variant:)

      # A hedge says how many plants it takes, never of which species: no price is known for them.
      def hedge_plants
        @hedge_plants ||= begin
          ideas = [ nil, *variant&.id ]
          HedgePlants.for(map.features.active.planned.where(kind: HedgePlants::KINDS, variant_id: ideas).to_a)&.fetch(:plants) || 0
        end
      end

      def prices
        @prices ||= quantities.palette.reject(&:draft?).filter_map { |item| [ item.key, item.unit_price ] if item.unit_price }.to_h
      end

      def cost_cents = plants.sum { |key, count| count * (prices[key] || 0) * 100 }.round

      def without_price = plants.sum { |key, count| prices[key] ? 0 : count } + hedge_plants
  end
end

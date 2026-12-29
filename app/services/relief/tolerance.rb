module Relief
  # How far the heights of a map's relief can be from the ground, as its
  # maker states it for open ground (`tolerance_m`, with where it is written
  # in `tolerance_source`, beside the terrain dataset in the region's relief
  # settings, db/seeds/40_relief.rb). A model
  # nobody states a figure for gets a cautious one from the size of its
  # cells, and says so: `stated` is false.
  class Tolerance
    Answer = Data.define(:metres, :stated, :source) do
      def centimetres = (metres * 100).round
      def as_json(*) = { m: metres, stated:, source: }
    end

    # Cell size (m) up to which → cautious tolerance (m).
    CAUTIOUS = { 1.0 => 0.2, 2.0 => 0.3, 5.0 => 0.5, 10.0 => 1.0, Float::INFINITY => 4.0 }.freeze

    # nil without a relief.
    def self.for(map)
      terrain = map.terrain
      return nil unless terrain&.ready?

      own = terrain.metadata["tolerance"]
      dataset = own.is_a?(Hash) ? own : map.region&.setting("relief", "datasets", "terrain")
      label = terrain.metadata.dig("sources", "terrain")
      # The figure speaks of one survey: a relief imported from another keeps the cautious one.
      stated = dataset.is_a?(Hash) && dataset["tolerance_m"].is_a?(Numeric) && (own || label == dataset["label"])
      return Answer.new(metres: dataset["tolerance_m"].to_f, stated: true, source: label.to_s) if stated

      Answer.new(metres: CAUTIOUS.find { |cell, _| terrain.cell_size_m.to_f <= cell }.last, stated: false, source: label.to_s)
    end
  end
end

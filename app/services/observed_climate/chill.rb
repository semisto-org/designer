class ObservedClimate
  # Winter cold and summer warmth, year by year (K02, Eric, December 2026):
  # what a fruit tree's chill requirement and its need of warmth to ripen
  # are compared with (Climate::ChillRisk).
  #
  # - chill hours: hours between 0 and 7.2 °C (the « 0-7.2 °C » chilling
  #   model), from 1 October to 31 March; a winter is named by the year of
  #   its January (1 October 2023 - 31 March 2024 = "2024") and counts only
  #   when nearly complete;
  # - growing degree days, base 10 °C: as in Indicators, for each complete
  #   year.
  #
  #   ObservedClimate::Chill.new(series.each_temperature, series.days).as_json
  #   # => { from_c: 0.0, to_c: 7.2, winters: { "1996" => 1180, ... }, gdd_base10: { "1995" => 1490, ... } }
  class Chill
    FROM_C = 0.0
    TO_C = 7.2
    # 182 days from 1 October to 31 March; a winter missing more than a few
    # days of data is left out.
    COMPLETE_HOURS = 175 * 24

    def initialize(hours, days)
      @hours = hours
      @days = days
    end

    def as_json(*)
      { from_c: FROM_C, to_c: TO_C, winters:, gdd_base10: }
    end

    private
      def winters
        counted = Hash.new(0)
        seen = Hash.new(0)
        @hours.each do |date, celsius|
          winter = winter_of(date) or next
          seen[winter] += 1
          counted[winter] += 1 if celsius > FROM_C && celsius <= TO_C
        end
        seen.select { |_, hours| hours >= COMPLETE_HOURS }.keys.sort.to_h { [ _1.to_s, counted[_1] ] }
      end

      def winter_of(date)
        if date.month >= 10 then date.year + 1
        elsif date.month <= 3 then date.year
        end
      end

      def gdd_base10
        @days.group_by { _1.date.year }.select { |_, days| days.size >= Indicators::COMPLETE_DAYS }.sort
             .to_h { |year, days| [ year.to_s, days.sum { [ _1.tmean - Indicators::GDD_BASE_C, 0.0 ].max }.round ] }
      end
  end
end

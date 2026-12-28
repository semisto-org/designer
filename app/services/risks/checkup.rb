module Risks
  # The risks of a map (Risks::Assessment) with what its people already went
  # to look at (MapRiskCheck): a check-up one does when one wants to. Nobody
  # is written to about a risk (Cathy, December 2026: the e-mails about
  # trees that could fall were alarming, and nothing said how to answer).
  #
  #   Risks::Checkup.new(map, include_networks: true).as_json
  #   # => { items: [{ key:, …, seen: { at:, by: } or nil }], counts: { … }, to_look_at: 3 }
  class Checkup
    def initialize(map, **)
      @map = map
      @assessment = Assessment.new(map, **)
    end

    def as_json(*)
      items = @assessment.items.map { |item| item.as_json.merge(seen: seen(item)&.as_json) }
      @assessment.as_json.merge(items:, to_look_at: items.count { _1[:seen].nil? })
    end

    private
      def seen(item)
        check = checks[item.key]
        check if check&.covers?(item)
      end

      def checks = @checks ||= @map.risk_checks.includes(:user).index_by(&:key)
  end
end

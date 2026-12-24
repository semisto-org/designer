module Flood
  # The past storms that can be replayed on a territory's land, and where
  # each stands, for its page and for the AI. Empty where the region
  # publishes nothing to replay one with.
  class Status
    def initialize(territory)
      @territory = territory
    end

    def as_json(*) = keys.map { |key| of(key) }

    # One storm; nil when the region has none by that name. `planted`: the
    # same rain with hedges and ponds, once the storm itself is there.
    def of(key)
      return unless keys.include?(key)

      record = records[[ key, "as_is" ]]
      planted = scenario(records[[ key, "planted" ]]) if record&.built? && settings.works
      { storm: key, ready: land?, **scenario(record), planted: planted&.merge(effect(record, records[[ key, "planted" ]])) }.compact
    end

    # What the AI needs of it: everything but what draws it.
    def as_mcp
      as_json.map { |storm| { **storm, planted: storm[:planted]&.except(*DRAWN) }.compact.except(*DRAWN) }
    end

    # The land comes from the detailed model.
    def land? = @territory.model&.built? || false

    private
      DRAWN = %i[sheets place plants].freeze

      def settings = @settings ||= Settings.for(@territory.region)
      def keys = settings&.storms&.keys || []
      def records = @records ||= TerritoryStorm.light.where(territory_id: @territory.id).index_by { |storm| [ storm.storm, storm.scenario ] }
      def scenario(record) = { **(record&.state || { status: "none" }), **shown(record) }

      # What the works change to the highest flow at each gauge, and to how
      # high the water stands in the commune's small valleys: 0.2 is a
      # fifth less. Shares only: the flows themselves would tell the measured ones.
      def effect(before, after)
        return {} unless after&.built?

        flows = after.metadata["highest_flows"].to_a.index_by { |site| site.values_at("name", "km2") }
        less = before.metadata["highest_flows"].to_a.filter_map do |site|
          with = flows[site.values_at("name", "km2")]
          { **site.slice("name", "river", "km2"), "less" => share(site["flow"], with["flow"]) } if with && site["flow"].positive?
        end
        depths = [ before, after ].map { |storm| storm.metadata["valley_depth"].to_f }
        { less:, less_valleys: (share(*depths) if depths.first.positive?), less_ha: (before.metadata["most"].to_f - after.metadata["most"].to_f).round(1) }.compact
      end

      def share(before, after) = (1 - (after / before)).round(3)

      # What the page reads the water with; the version is in the address:
      # browsers keep a sheet for good.
      def shown(record)
        return {} unless record&.built?

        address = "/territories/#{@territory.id}/storms/#{record.storm}"
        query = { scenario: record.scenario, v: record.version }.to_query
        { sheets: "#{address}/sheets/{sheet}?#{query}", place: record.metadata["place"], plants: ("#{address}/plants/{z}/{x}/{y}?#{query}" if record.scenario == "planted") }.compact
      end
  end
end

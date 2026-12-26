module Flood
  # The past storms that can be replayed on a territory's land, and where
  # each stands, for its page and for the AI. Empty where the region
  # publishes nothing to replay one with.
  class Status
    def initialize(territory)
      @territory = territory
    end

    def as_json(*) = keys.map { |key| of(key) }

    # One storm; nil when the region has none by that name. `planted`,
    # `regenerated` and `neighbours`: the same rain on the land those plant (Works), once the
    # storm itself is there.
    def of(key)
      return unless keys.include?(key)

      record = records[[ key, "as_is" ]]
      with = PLANTING.filter_map do |name|
        after = records[[ key, name ]]
        [ name.to_sym, comparable?(record, after) ? { **scenario(after), **effect(record, after) } : scenario(after).except(:change, :changes) ] if record&.built? && settings.works(name)
      end
      { storm: key, ready: land?, **scenario(record), **with.to_h, partners: settings.partners.map { |name, url| { key: name, url: } } }
    end

    # What the AI needs of it: everything but what draws it.
    def as_mcp
      as_json.map { |storm| storm.except(*DRAWN).to_h { |key, value| [ key, PLANTING.include?(key.to_s) ? value.except(*DRAWN) : value ] } }
    end

    # The land comes from the detailed model.
    def land? = @territory.model&.built? || false

    private
      DRAWN = %i[sheets place plants drawing changes].freeze
      PLANTING = (TerritoryStorm::SCENARIOS - %w[as_is]).freeze

      def settings = @settings ||= Settings.for(@territory.region)
      def keys = settings&.storms&.keys || []
      def records = @records ||= TerritoryStorm.light.where(territory_id: @territory.id).index_by { |storm| [ storm.storm, storm.scenario ] }
      def scenario(record) = { **(record&.state || { status: "none" }), **shown(record), outdated: (true if record&.built? && record.metadata["version"] != Build::VERSION) }.compact

      # Worked out by the same version, and set over this very storm, not over one worked out again since.
      def comparable?(before, after)
        !after&.built? || (before.metadata["version"] == after.metadata["version"] && [ nil, before.built_at.to_i ].include?(after.metadata["against"]))
      end

      # What the works change to the highest flow at each gauge, to how high
      # the water stands in the commune's small valleys, and to the streets
      # and houses it reaches: 0.2 is a fifth less. Shares only: the flows themselves would tell the measured ones.
      def effect(before, after)
        return {} unless after&.built?

        flows = after.metadata["highest_flows"].to_a.index_by { |site| site.values_at("name", "km2") }
        less = before.metadata["highest_flows"].to_a.filter_map do |site|
          with = flows[site.values_at("name", "km2")]
          { **site.slice("name", "river", "km2"), "less" => share(site["flow"], with["flow"]) } if with && site["flow"].positive?
        end
        depths, built = %w[valley_depth built_ha].map { |figure| [ before, after ].map { |storm| storm.metadata[figure] } }
        { less:, less_valleys: share(*depths), less_built: share(*built), less_ha: (before.metadata["most"].to_f - after.metadata["most"].to_f).round(1) }.compact
      end

      # Nil where one of the two was not worked out.
      def share(before, after)
        (1 - (after / before.to_f)).round(3) if before&.positive? && after
      end

      # What the page reads the water with; the version is in the address:
      # browsers keep a sheet for good.
      def shown(record)
        return {} unless record&.built?

        address = "/territories/#{@territory.id}/storms/#{record.storm}"
        query = { scenario: record.scenario, v: record.version }.to_query
        { sheets: "#{address}/sheets/{sheet}?#{query}", place: record.metadata["place"], plants: ("#{address}/plants/{z}/{x}/{y}?#{query}" if PLANTING.include?(record.scenario)),
          drawing: ("#{address}/sheets/plan?#{query}" if record.metadata.dig("works", "visits")), changes: ("#{address}/sheets/change?#{query}" if record.metadata["change"]) }.compact
      end
  end
end

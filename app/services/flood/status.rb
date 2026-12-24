module Flood
  # The past storms that can be replayed on a territory's land, and where
  # each stands, for its page and for the AI. Empty where the region
  # publishes nothing to replay one with.
  class Status
    def initialize(territory)
      @territory = territory
    end

    def as_json(*) = keys.map { |key| of(key) }

    # One storm; nil when the region has none by that name.
    def of(key)
      return unless keys.include?(key)

      record = records[key]
      { storm: key, ready: land?, **(record&.state || { status: "none" }), **shown(record) }.compact
    end

    # What the AI needs of it: everything but what draws it.
    def as_mcp = as_json.map { |storm| storm.except(:sheets, :place) }

    # The land comes from the detailed model.
    def land? = @territory.model&.built? || false

    private
      def keys = @keys ||= Settings.for(@territory.region)&.storms&.keys || []
      def records = @records ||= TerritoryStorm.light.where(territory_id: @territory.id, scenario: "as_is").index_by(&:storm)

      # What the page reads the water with; the version is in the address:
      # browsers keep a sheet for good.
      def shown(record)
        return {} unless record&.built?

        { sheets: "/territories/#{@territory.id}/storms/#{record.storm}/sheets/{sheet}?v=#{record.version}", place: record.metadata["place"] }
      end
  end
end

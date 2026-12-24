module Maquette
  # Where a commune's detailed model stands, for its page and for the AI:
  # nil where the region publishes nothing to build one from.
  class Status
    def initialize(territory)
      @territory = territory
    end

    def available? = Settings.for(@territory.region).present? && @territory.boundary.present?

    def as_json(*)
      return unless available? || model&.built?

      { **(model&.state || { status: "none" }), **shown }.compact
    end

    private
      def model
        return @model if defined?(@model)

        @model = TerritoryModel.light.find_by(territory_id: @territory.id)
      end

      # What the page reads the model with. The version is in the address:
      # browsers keep a tile for good. `level`: the commune's middle height.
      def shown
        return {} unless model&.built?

        { tiles: "/territories/#{@territory.id}/model/{kind}/{z}/{x}/{y}?v=#{model.version}", level: model.metadata["level"].to_i, attribution: model.metadata["attribution"] }
      end
  end
end

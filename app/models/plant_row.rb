# A row of plants set in one stroke in the 3D view (relief/stroke): all of its
# plants are on the map, or none. Each one is an ordinary plant, saved, checked,
# numbered and told to the open editors like a plant set alone.
#
# `token` is the stroke's own: when the answer to a first request was lost and
# the row is sent again, the plants already there are given back instead of a
# second row on the same spots (IdempotentRequest, kept a week).
class PlantRow
  # ROW_LIMIT in app/frontend/relief/stroke/planting.ts.
  LIMIT = 60

  class TooLong < StandardError; end
  class Gone < StandardError; end

  def initialize(map:, user:)
    @map = map
    @user = user
  end

  # The plants, in the order of the line. Raises ActiveRecord::RecordInvalid
  # with the first plant refused.
  def plant!(token:, positions:, properties: {}, variant_id: nil)
    raise TooLong if positions.size > LIMIT

    key = "plant_row:#{map.id}:#{token}"
    already_planted(key) || MapFeature.transaction do
      plants = set(positions, properties.except("number"), variant_id)
      IdempotentRequest.forget_old
      IdempotentRequest.create!(user:, key:, status: 201, body: plants.map(&:id).to_json)
      plants
    end
  rescue ActiveRecord::RecordNotUnique
    # The same row, sent twice at the same moment: the other one won.
    already_planted(key) or raise
  end

  # To the trash together, or not at all when one has left the map.
  def trash!(ids)
    together(map.features, ids) { |plant| plant.trash!(by: user) }
  end

  def restore!(ids)
    together(map.features.trashed, ids) { |plant| plant.restore!(by: user) }
  end

  private
    attr_reader :map, :user

    def set(positions, properties, variant_id)
      number = nil
      positions.map do |position|
        plant = map.features.new(layer: "plants", kind: PlantableFeature::PLANT, variant_id:, created_by: user, updated_by: user,
          geometry: { type: "Point", coordinates: position }, properties: number ? properties.merge("number" => number) : properties)
        plant.save!
        # The first takes the next free number and holds the map: the others follow it.
        number = plant.plant_number + 1
        plant
      end
    end

    def already_planted(key)
      done = IdempotentRequest.find_by(user:, key:) or return
      map.features.where(id: JSON.parse(done.body)).order(:id).to_a
    end

    def together(scope, ids)
      ids = ids.map(&:to_i).uniq
      MapFeature.transaction do
        plants = scope.where(kind: PlantableFeature::PLANT, id: ids).order(:id).to_a
        raise Gone if ids.empty? || plants.size != ids.size
        plants.each { |plant| yield plant }
      end
    end
end

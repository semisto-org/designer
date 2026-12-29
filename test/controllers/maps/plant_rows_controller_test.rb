require "test_helper"
require_relative "../../test_helpers/billing_test_helper"

# A row drawn in the 3D view: one request, every plant or none.
class Maps::PlantRowsControllerTest < ActionDispatch::IntegrationTest
  include ActionCable::TestHelper
  include BillingTestHelper

  setup do
    sign_in_as users(:michael)
    @map = maps(:ahinvaux)
    @apple = plant_species(:apple)
  end

  test "plants the whole row, in order, each with its number, author and default properties" do
    @map.features.create!(layer: "plants", kind: "plant", geometry: { type: "Point", coordinates: [ 4.905, 50.34 ] }, properties: { "number" => 41 })
    assert_difference -> { @map.features.where(kind: "plant").count }, 3 do
      assert_broadcasts(MapFeaturesChannel.broadcasting_for(@map), 3) { plant_row }
    end
    assert_response :created
    features = response.parsed_body["features"]
    assert_equal [ 4.9050, 4.9051, 4.9052 ], features.map { _1.dig("geometry", "coordinates", 0) }
    assert_equal [ 42, 43, 44 ], features.map { _1.dig("properties", "number") }
    assert_equal [ @apple.id ], features.map { _1.dig("properties", "species_id") }.uniq
    assert_equal [ users(:michael) ], MapFeature.where(id: features.pluck("id")).map(&:created_by).uniq

    # The same as a plant set alone.
    post map_features_path(@map), params: { feature: { layer: "plants", kind: "plant", geometry: { type: "Point", coordinates: [ 4.9053, 50.34 ] }, properties: { species_id: @apple.id } } }, as: :json
    alone = response.parsed_body
    assert_equal alone["properties"].keys.sort, features.last["properties"].keys.sort
    assert_equal 45, alone.dig("properties", "number")
  end

  test "one plant refused, none is planted" do
    assert_no_difference -> { MapFeature.unscoped.count } do
      plant_row positions: [ [ 4.905, 50.34 ], [ 4.9051, 50.34 ] ], properties: { species_id: 0 }
    end
    assert_response :unprocessable_entity
    assert_predicate response.parsed_body["message"], :present?
    assert_not IdempotentRequest.exists?(user: users(:michael))
  end

  test "a failure half way leaves nothing" do
    count = 0
    fail_third = ->(plant) { raise ActiveRecord::RecordInvalid, plant if (count += 1) == 3 }
    MapFeature.set_callback(:create, :after, fail_third)
    assert_no_difference(-> { MapFeature.unscoped.count }) { plant_row }
    assert_response :unprocessable_entity
  ensure
    MapFeature.skip_callback(:create, :after, fail_third)
  end

  test "sent again after a lost answer, it gives the same plants back" do
    plant_row token: "stroke-1"
    ids = response.parsed_body["features"].pluck("id")
    assert_no_difference -> { MapFeature.count } do
      plant_row token: "stroke-1"
    end
    assert_response :created
    assert_equal ids, response.parsed_body["features"].pluck("id")
    # Another stroke, or another map, is another row.
    assert_difference(-> { MapFeature.count }, 3) { plant_row token: "stroke-2" }
  end

  test "taken back and put back in one request, with the same plants and numbers" do
    plant_row
    features = response.parsed_body["features"]
    ids = features.pluck("id")
    delete map_plant_row_path(@map), params: { ids: }, as: :json
    assert_response :no_content
    assert_equal 0, MapFeature.where(id: ids).count

    post restore_map_plant_row_path(@map), params: { ids: }, as: :json
    assert_response :success
    assert_equal features.map { _1.dig("properties", "number") }, response.parsed_body["features"].map { _1.dig("properties", "number") }
    assert_equal 3, MapFeature.where(id: ids).count
  end

  test "a row one plant has left is not taken back by halves" do
    plant_row
    ids = response.parsed_body["features"].pluck("id")
    MapFeature.find(ids.second).trash!
    delete map_plant_row_path(@map), params: { ids: }, as: :json
    assert_response :not_found
    assert_equal 2, MapFeature.where(id: ids).count
  end

  test "only plants of this map are taken back" do
    delete map_plant_row_path(@map), params: { ids: [ map_features(:pond).id ] }, as: :json
    assert_response :not_found
    assert_not map_features(:pond).reload.trashed?
  end

  test "drawn in a variant, the row belongs to it; another map's is refused" do
    variant = @map.variants.create!(name: "Verger", position: 9)
    plant_row variant_id: variant.id
    assert_equal [ variant.id ], response.parsed_body["features"].map { _1.dig("properties", "variant_id") }.uniq

    other = Map.create!(name: "Ailleurs", owner: users(:michael), region: regions(:wallonia)).variants.create!(name: "Autre", position: 1)
    assert_no_difference(-> { MapFeature.count }) { plant_row token: "x", variant_id: other.id }
    assert_response :unprocessable_entity
  end

  test "too long a row, or no place at all, is refused" do
    plant_row positions: Array.new(PlantRow::LIMIT + 1) { |i| [ 4.905 + i * 0.00001, 50.34 ] }
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["message"], "60"
    plant_row positions: [ "ici" ]
    assert_response :bad_request
  end

  test "over the owner's plan, nothing more is planted" do
    Map.create!(name: "Plus ancienne", owner: users(:michael), region: regions(:wallonia), created_at: 1.year.ago)
    with_billing do
      assert_no_difference(-> { MapFeature.count }) { plant_row }
    end
    assert_response :forbidden
    assert_equal "read_only_by_plan", response.parsed_body["code"]
  end

  test "a viewer plants nothing, nor on an archived map" do
    @map.archive!
    plant_row
    assert_response :forbidden
    @map.update!(archived_at: nil)
    sign_in_as map_memberships(:ahinvaux_viewer).user
    assert_no_difference(-> { MapFeature.count }) { plant_row }
    assert_response :forbidden
  end

  private
    def plant_row(token: "stroke", positions: [ [ 4.9050, 50.34 ], [ 4.9051, 50.34 ], [ 4.9052, 50.34 ] ], properties: { species_id: @apple.id }, **rest)
      post map_plant_row_path(@map), params: { row: { token:, positions:, properties:, **rest } }, as: :json
    end
end

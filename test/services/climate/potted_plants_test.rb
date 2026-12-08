require "test_helper"

class Climate::PottedPlantsTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    # Stands in for a basil: harmed below 5 °C.
    @apple = plant_species(:apple).tap { _1.update_columns(min_temperature_c: 5, hardiness_zone: nil) }
    @alder = plant_species(:alder)
  end

  def plant!(species, potted: false, name: nil, lng: 4.906)
    props = { "species_id" => species.id }
    props["potted"] = true if potted
    @map.features.create!(layer: "plants", kind: "plant", name:, geometry: point(lng:, lat: 50.341), properties: props)
  end

  test "potted is true or absent" do
    plant = plant!(@apple, potted: true)
    assert_equal true, plant.properties["potted"]
    assert plant.potted?
    plant.update!(properties: plant.properties.merge("potted" => "false"))
    assert_not plant.reload.properties.key?("potted")
    assert_not plant.potted?
  end

  test "the potted plants to bring in, and the species grown only in pots" do
    plant!(@apple, potted: true, name: "Basilic du perron")
    plant!(@alder, potted: true, lng: 4.907)
    plant!(@alder, lng: 4.908)
    potted = Climate::PottedPlants.new(@map)

    assert potted.any?
    # The alder holds -40 °C: a -3 °C night does not reach it.
    assert_equal [ "Basilic du perron" ], potted.to_bring_in(-3)
    # One alder stays in the ground: only the apple is grown only in pots.
    assert_equal Set[@apple.id], potted.only_potted_species_ids
  end

  test "a potted plant is never at risk for the cold" do
    traits = Climate::PlantTraits.new(min_temperature_c: 5)
    assert_equal "at_risk", Climate::PlantCheck.new(traits).today({ extreme_min_c: -10 })[:status]
    assert_equal "ok", Climate::PlantCheck.new(traits, potted: true).today({ extreme_min_c: -10 })[:status]
  end

  test "the frost alert says what to bring in and leaves potted species out of the plants at risk" do
    plant!(@apple, potted: true, name: "Basilic")
    stub_request(:get, %r{customer-api\.open-meteo\.com/v1/forecast})
      .to_return(status: 200, body: file_fixture("open_meteo/forecast.json").read, headers: { "Content-Type" => "application/json" })
    provider = Providers::Climate.for(@map.region, env: { "OPEN_METEO_API_KEY" => "secret" })
    json = Climate::ForecastReport.new(@map, provider:).as_json
    frost = json["alerts"].find { _1["kind"] == "frost" }
    assert_equal [ "Basilic" ], frost["bringIn"]
    assert_not frost["plants"].any? { _1["name"] == @apple.common_name }
  end

  test "the phones of the map hear of the frost once, in their language" do
    plant!(@apple, potted: true, name: "Basilic")
    user = users(:michael)
    user.update!(chat_notify_push: true, locale: "nl")
    PushDevice.register!(user, token: "ExponentPushToken[abc]", platform: "ios")
    provider = Struct.new(:sent) do
      def configured? = true
      def deliver(messages) = (sent.concat(messages); [])
    end.new([])
    today = Date.new(2026, 12, 8)
    forecast = { "available" => true, "alerts" => [ { "kind" => "frost", "dates" => %w[2026-12-09 2026-12-15], "minC" => -3.4 } ] }

    with_memory_cache do
      reached = Climate::FrostPush.new(@map, provider:, today:, forecast:).deliver
      assert_includes reached, user.id
      message = provider.sent.find { _1[:to] == "ExponentPushToken[abc]" }
      assert_match "Basilic", message[:body]
      assert_match "binnen", message[:body]
      assert_equal({ type: "frost", mapId: @map.id }, message[:data])
      assert_empty Climate::FrostPush.new(@map, provider:, today:, forecast:).deliver, "once per frost night"
    end

    far = { "available" => true, "alerts" => [ { "kind" => "frost", "dates" => %w[2026-12-14], "minC" => -3.4 } ] }
    assert_empty Climate::FrostPush.new(@map, provider:, today:, forecast: far).deliver, "a frost next week can wait"
  end

  private
    def with_memory_cache
      original = Rails.cache
      Rails.cache = ActiveSupport::Cache::MemoryStore.new
      yield
    ensure
      Rails.cache = original
    end
end

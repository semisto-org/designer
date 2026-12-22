require "test_helper"

class Risks::CheckupTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    @pond = @map.features.create!(layer: "water", kind: "pond", name: "Mare",
      geometry: { "type" => "Polygon", "coordinates" => [ [ [ 4.908, 50.341 ], [ 4.9081, 50.341 ], [ 4.9081, 50.3411 ], [ 4.908, 50.341 ] ] ] })
  end

  def reading = Risks::Checkup.new(@map.reload, climate: false, observed: {}).as_json
  def pond_risk = reading[:items].find { _1[:key] == "rain:#{@pond.id}" }

  test "a risk is to look at until someone ticks it" do
    before = reading[:to_look_at]
    assert_nil pond_risk[:seen]
    @map.risk_checks.create!(key: "rain:#{@pond.id}", severity: "watch", feature_ids: [ @pond.id ], user: users(:michael))
    assert_equal users(:michael).display_name, pond_risk[:seen][:by]
    assert_equal before - 1, reading[:to_look_at]
  end

  test "a risk that names new elements, or became more serious, is to look at again" do
    item = Risks::Assessment::Item.new(key: "tree_fall:1", kind: "tree_fall", severity: "watch", feature_ids: [ 1, 2 ], point: nil, title: "", why: "", todo: "")
    check = MapRiskCheck.new(key: "tree_fall:1", severity: "watch", feature_ids: [ 1, 2, 3 ])
    assert check.covers?(item)
    assert_not check.covers?(item.with(feature_ids: [ 1, 4 ]))
    assert_not check.covers?(item.with(severity: "high"))
  end

  test "every kind of key can be ticked" do
    [ "fire:sector:12", "frost:plants", "wind:cold_wind", "tree_fall:3", "chill:cold:12-" ].each do |key|
      assert @map.risk_checks.build(key:, severity: "high").valid?, key
    end
    assert_not @map.risk_checks.build(key: "n'importe quoi", severity: "high").valid?
  end
end

require "test_helper"

class HedgeGrowthTest < ActiveSupport::TestCase
  CASES = JSON.parse(Rails.root.join("test/fixtures/files/hedge_growth_cases.json").read)["cases"]

  test "matches the browser's hedge growth (relief/hedges.ts), case by case" do
    CASES.each do |c|
      input = c["input"]
      growth = HedgeGrowth.for(input["kind"], input["properties"])
      if c["growth"].nil?
        assert_nil growth, input.inspect
        next
      end
      c["growth"].each do |key, value|
        if value.is_a?(Numeric)
          assert_in_delta value, growth[key.to_sym], 1e-9, "#{input.inspect} #{key}"
        else
          assert_equal value, growth[key.to_sym], "#{input.inspect} #{key}"
        end
      end
      c["sizes"].each do |s|
        size = HedgeGrowth.size_at(growth, age: s["age"] == "adult" ? :adult : s["age"])
        if s["expected"].nil?
          assert_nil size, "#{input.inspect} at #{s['age']}"
        else
          assert_in_delta s["expected"]["height"], size[:height], 1e-5, "#{input.inspect} at #{s['age']}"
          assert_in_delta s["expected"]["width"], size[:width], 1e-5, "#{input.inspect} at #{s['age']}"
        end
      end
    end
  end

  test "a planned hedge grows from its planting, one marked done from that day, one already there is grown" do
    today = Date.new(2026, 12, 1)
    assert_in_delta 5.0, HedgeGrowth.age_at({ "planned" => true }, target: today.next_year(5), planting: today), 0.01
    assert_in_delta 2.0, HedgeGrowth.age_at({ "built_on" => "2024-12-01" }, target: today), 0.01
    assert_equal :adult, HedgeGrowth.age_at({}, target: today)
  end

  test "a hedge closes in a few years, a windbreak takes longer" do
    hedge = HedgeGrowth.closing_year(HedgeGrowth.for("hedge", {}))
    windbreak = HedgeGrowth.closing_year(HedgeGrowth.for("windbreak", {}))
    assert_includes 3..6, hedge
    assert_operator windbreak, :>, hedge
  end

  test "a windbreak is 3 to 4 m high five years after planting (Semisto's practice)" do
    height = HedgeGrowth.size_at(HedgeGrowth.for("windbreak", {}), age: 5)[:height]
    assert_includes 3.0..4.0, height
  end
end

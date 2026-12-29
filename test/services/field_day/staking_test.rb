require "test_helper"
require "test_helpers/field_day_helper"

class FieldDay::StakingTest < ActiveSupport::TestCase
  include FieldDayHelper

  setup do
    @map = field_map
    @house = house(@map)
    @walnut = walnut(@map)
  end

  def staking(*features, **options) = FieldDay::Staking.new(@map, features:, **options)

  test "a swale: every tape, the length and the levels are those of the land" do
    json = staking(swale(@map)).as_json
    assert_equal "line", json[:shape]
    assert_equal 9, json[:stakes].size, "40 m, one every 5 m"
    fixed = json[:fixed]
    assert_equal [ @house.id, @walnut.id ], [ fixed[:a][:featureId], fixed[:b][:featureId] ].sort_by { _1 == @house.id ? 0 : 1 }
    json[:stakes].each do |stake|
      at = [ stake[:lng], stake[:lat] ]
      %i[a b].each { |side| assert_in_delta postgis(at, [ fixed[side][:lng], fixed[side][:lat] ]), stake[side][:m], 0.0051 }
      assert_in_delta 0, stake[:level], 0.02, "it follows the contour"
    end
    assert_in_delta postgis([ fixed[:a][:lng], fixed[:a][:lat] ], [ fixed[:b][:lng], fixed[:b][:lat] ]), fixed[:between], 0.0051
    length = @map.features.where(kind: "swale").pick(Arel.sql("ST_Length(geometry::geography)"))
    assert_in_delta length, json[:length], 0.0051
    assert_in_delta length, json[:stakes].last[:along], 0.0051
    assert_in_delta 0, json[:drop], 0.02
    assert json[:levelLine]
  end

  test "a line down the slope says its fall, stake by stake, and how much a tape pulled tight adds" do
    ditch = @map.features.create!(layer: "water", kind: "ditch", geometry: line_of([ 0, 10 ], [ 0, -20 ]), properties: { "planned" => true })
    json = staking(ditch).as_json
    assert_in_delta(-3.0, json[:fall], 0.03)
    json[:stakes].each { |stake| assert_in_delta(-stake[:along] * 0.1, stake[:level], 0.03) }
    # 30 m on the flat, 3 m lower: 30.15 m on the ground.
    assert_in_delta 30.15, json[:ground], 0.03
    last = json[:stakes].last[:a]
    assert_operator last[:taut], :>, last[:m] + 0.1
  end

  test "never from something only planned, to be taken away, or that nobody says was built" do
    @map.features.where(id: [ @house.id, @walnut.id ]).destroy_all
    @map.features.create!(layer: "existing", kind: "building", name: "Grange à venir", geometry: outline_of([ -5, 8 ], [ 2, 8 ], [ 2, 12 ], [ -5, 12 ]), properties: { "planned" => true })
    @map.features.create!(layer: "structures", kind: "shed", name: "Abri dessiné", geometry: outline_of([ 5, 8 ], [ 8, 8 ], [ 8, 11 ], [ 5, 11 ]), properties: { "planned" => true })
    @map.features.create!(layer: "structures", kind: "shed", name: "Abri peut-être", geometry: outline_of([ 5, -8 ], [ 8, -8 ], [ 8, -5 ], [ 5, -5 ]))
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Peuplier", geometry: dot(3, 9), properties: { "to_remove" => true })
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Frêne tombé", geometry: dot(3, 6), properties: { "removed_on" => "2025-02-01" })
    @map.features.create!(layer: "plants", kind: "plant", geometry: dot(3, 5), properties: { "species_id" => plant_species(:apple).id })
    json = staking(swale(@map)).as_json
    assert_empty json[:candidates]
    assert_empty json[:fixed].slice(:a, :b, :between)
    assert json[:stakes].none? { _1[:a] || _1[:b] }

    oak = @map.features.create!(layer: "existing", kind: "existing_tree", name: "Chêne", geometry: dot(0, 15))
    json = staking(swale(@map)).as_json
    assert_equal oak.id, json[:fixed][:a][:featureId], "one alone still helps"
    assert_nil json[:fixed][:b]

    built = @map.features.create!(layer: "structures", kind: "shed", name: "Abri", geometry: outline_of([ -15, 8 ], [ -12, 8 ], [ -12, 11 ], [ -15, 11 ]), properties: { "built_on" => "2024-05-01" })
    assert_equal [ built.id, oak.id ].to_set, staking(swale(@map)).fixed.map(&:feature_id).to_set
  end

  test "two points almost in line with the stakes are left for two that cross well" do
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Dans l'axe", geometry: dot(28, 0.5))
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Dans l'axe aussi", geometry: dot(-27, 0.5))
    chosen = staking(swale(@map))
    assert_empty chosen.fixed.map(&:label).grep(/axe/)
    assert_operator chosen.as_json[:stakes].map { _1[:crossing][:deg] }.min, :>=, FieldDay::FixedPoints::WEAK_DEG
  end

  test "a corner behind the house is not in sight of the stakes" do
    json = staking(swale(@map)).as_json
    refute_match(/nord/, json[:fixed][:a][:label] + json[:fixed][:b][:label])
    north = json[:candidates].find { _1[:label].include?("nord-ouest") }
    forced = staking(swale(@map), fixed: [ north[:key], @walnut.id.to_s ]).as_json
    assert_equal north[:key], forced[:fixed][:a][:key], "the person chooses"
    assert forced[:stakes].last[:a][:hidden]
  end

  test "a shelter is set out by its corners, with its two diagonals" do
    shelter = @map.features.create!(layer: "structures", kind: "shelter", geometry: outline_of([ 0, -10 ], [ 4, -10 ], [ 4, -13 ], [ 0, -13 ]), properties: { "planned" => true })
    json = staking(shelter).as_json
    assert_equal "corners", json[:shape]
    assert_equal 4, json[:stakes].size
    assert_equal [ 5.0, 5.0 ], json[:diagonals].map { _1[:m] }
    assert_in_delta 14, json[:length], 0.01
  end

  test "a pond is staked all around, from where its rim is lowest" do
    ring = (0...12).map { |i| [ 6 * Math.cos(i * Math::PI / 6), -10 + 6 * Math.sin(i * Math::PI / 6) ] }
    pond = @map.features.create!(layer: "water", kind: "pond", geometry: outline_of(*ring), properties: { "planned" => true, "rounded" => true, "rounding" => 7 })
    json = staking(pond).as_json
    assert_equal "outline", json[:shape]
    assert_equal "lowest", json[:stakes].first[:role]
    assert json[:stakes].drop(1).all? { _1[:level] >= -0.01 }
    assert_equal 0, json[:stakes].first[:along]
    assert_operator json[:length], :<, 37.3, "along the rounded rim, shorter than its corners"
  end

  test "a pond drawn with straight sides starts at its lowest corner, and says what its slope does to the water" do
    pond = @map.features.create!(layer: "water", kind: "pond", geometry: outline_of([ -4, -6 ], [ 4, -6 ], [ 4, -14 ], [ -4, -14 ]), properties: { "planned" => true })
    plan = staking(pond)
    json = plan.as_json
    assert_equal %w[lowest corner corner corner], json[:stakes].pluck(:role)
    assert(json[:stakes].all? { _1[:level] >= -0.01 })
    assert_equal 0, json[:stakes].first[:along]
    assert_in_delta 32, json[:length], 0.02
    assert_equal 1, plan.lowest
    assert_match(/80\u00a0cm.*le 1/, FieldDay::Doubts.new(plan).find("level").body)
  end

  test "a row of plants: one stake each, in order, with its name" do
    plants = [ 12, 0, 6 ].map { |x| @map.features.create!(layer: "plants", kind: "plant", geometry: dot(x, -5), properties: { "species_id" => plant_species(:apple).id }) }
    json = staking(*plants).as_json
    assert_equal "points", json[:shape]
    assert_includes [ [ 0, 6, 12 ], [ 12, 6, 0 ] ], json[:stakes].map { |s| (FieldDay::Geodesy.offset(ORIGIN, [ s[:lng], s[:lat] ]).first).round }
    assert_equal [ 6.0, 6.0 ], json[:stakes].filter_map { _1[:fromPrevious] }
    assert json[:stakes].all? { _1[:label].present? }
  end

  test "neither what already stands nor a cable is staked, and one line at a time" do
    cable = @map.features.create!(layer: "networks", kind: "electric_line", geometry: line_of([ 0, 0 ], [ 5, 0 ]))
    [ [ cable ], [ @walnut ], [ swale(@map), swale(@map) ] ].each { |features| assert_raises(FieldDay::Error) { staking(*features) } }
    assert_raises(FieldDay::Error) { FieldDay::Staking.for(@map, ids: [ maps(:ahinvaux).features.first&.id || 0 ]) }
  end

  test "the stakes taken outside keep their numbers and fixed points until the line moves" do
    line = swale(@map)
    taken = staking(line, spacing: 10, fixed: [ @walnut.id.to_s, "#{@house.id}:0" ])
    line.update!(properties: line.properties.merge("staking" => taken.to_property(on: Date.new(2027, 1, 2))))
    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Un arbre mieux placé", geometry: dot(0, 16))

    again = staking(line.reload).as_json
    assert again[:kept]
    assert_equal "2027-01-02", again[:takenOn]
    assert_equal 5, again[:stakes].size
    assert_equal [ @walnut.id.to_s, "#{@house.id}:0" ], [ again[:fixed][:a][:key], again[:fixed][:b][:key] ]
    assert_equal taken.as_json[:stakes].map { _1[:a] }, again[:stakes].map { _1[:a] }

    line.update!(geometry: line_of([ -20, -3 ], [ 20, -3 ]))
    moved = staking(line.reload).as_json
    refute moved[:kept]
    assert moved[:changed], "the paper no longer says true"
  end

  test "the tolerance is the one the relief's maker states, or a cautious one said as such" do
    refute staking(swale(@map)).as_json[:tolerance][:stated]
    @map.region.update!(settings: @map.region.settings.merge("relief" => { "datasets" => { "terrain" => { "label" => "Un relevé", "tolerance_m" => 0.1 } } }))
    @map.terrain.update!(metadata: { "sources" => { "terrain" => "Un relevé" } })
    assert_equal({ m: 0.1, stated: true, source: "Un relevé" }, staking(swale(@map)).as_json[:tolerance])
    @map.terrain.update!(metadata: { "sources" => { "terrain" => "Un relevé plus ancien" } })
    refute staking(swale(@map)).as_json[:tolerance][:stated], "the figure is that of one survey"
  end

  test "without a relief, the tapes are there and the levels are not made up" do
    @map.terrain.destroy!
    @map = Map.find(@map.id)
    json = staking(swale(@map)).as_json
    assert json[:stakes].all? { _1[:a] && _1[:level].nil? }
    assert_nil json[:drop]
    assert_nil json[:tolerance]
  end

  test "the sketch shows what stands around, never a pipe" do
    @map.features.create!(layer: "networks", kind: "water_pipe", geometry: line_of([ -20, 5 ], [ 20, 5 ]))
    sketch = FieldDay::Sketch.new(@map, staking(swale(@map))).as_json
    assert_equal %w[building existing_tree], sketch[:things].map { _1[:kind] }.sort
    assert_equal [ 0, 0 ], sketch[:stakes].first
    assert_in_delta 180, sketch[:downhill][:bearing], 3
    assert_in_delta 10, sketch[:downhill][:pct], 0.5
    assert_operator sketch[:contours].size, :>, 3
  end
end

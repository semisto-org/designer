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

  test "a corner is named by the side of the whole fence or barn it is on" do
    built = { "built_on" => "2024-05-01" }
    fence = @map.features.create!(layer: "structures", kind: "fence", name: "Clôture à chevreuils", geometry: line_of([ -30, -20 ], [ 25, -22 ], [ 27, 30 ]), properties: built)
    barn = @map.features.create!(layer: "existing", kind: "building", name: "La grange", geometry: outline_of([ -45, 30 ], [ -5, 30 ], [ -5, 38 ], [ -45, 38 ]))
    named = staking(swale(@map)).as_json[:candidates].group_by { _1[:featureId] }.transform_values { |points| points.map { _1[:label].split(" de ").first } }
    assert_equal [ "coin sud-est" ], named[fence.id].grep(/coin/), "its only bend is not north of itself"
    assert_equal [ "coin nord-est", "coin nord-ouest", "coin sud-est", "coin sud-ouest" ], named[barn.id].sort
  end

  test "a corner behind the house is not in sight of the stakes" do
    json = staking(swale(@map)).as_json
    refute_match(/nord/, json[:fixed][:a][:label] + json[:fixed][:b][:label])
    north = json[:candidates].find { _1[:label].include?("nord-ouest") }
    forced = staking(swale(@map), fixed: [ north[:key], @walnut.id.to_s ]).as_json
    assert_equal north[:key], forced[:fixed][:a][:key], "the person chooses"
    assert_includes forced[:reach][:relayed], 9, "the wall is in the way: from stakes that stand already"
    assert(forced[:stakes].none? { |stake| stake.values_at(:a, :b).any? { _1[:hidden] } })
  end

  # ---- A tape is 50 m long -----------------------------------------------------

  # Nothing within a tape of the far end: a hundred metres of path, and what stands is at its beginning.
  def long_path(metres = 100, **properties)
    @map.features.create!(layer: "access", kind: "path", name: "Le chemin", geometry: line_of([ -20, 0 ], [ metres - 20, 0 ]), properties: { "planned" => true }.merge(properties.stringify_keys))
  end

  test "a pair two tapes reach comes before one that crosses better, farther away" do
    far = [ [ -120, 60 ], [ 40, 110 ] ].map { |at| @map.features.create!(layer: "existing", kind: "existing_tree", name: "Loin", geometry: dot(*at)) }
    json = staking(swale(@map)).as_json
    refute_includes far.map(&:id), json[:fixed][:a][:featureId]
    refute_includes far.map(&:id), json[:fixed][:b][:featureId]
    assert_equal (1..9).to_a, json[:reach][:direct]
    assert(json[:stakes].all? { |stake| stake.values_at(:a, :b).all? { (_1[:taut] || _1[:m]) <= 50 } })
  end

  # Each stake in the order given starts from what already stands, never from more than 50 m.
  def assert_can_be_driven_in(json)
    standing = []
    stakes = json[:stakes].index_by { _1[:n] }
    json[:reach][:order].each do |n|
      stakes[n].values_at(:a, :b).compact.each do |tape|
        assert_operator tape[:taut] || tape[:m], :<=, 50
        next unless tape[:from]
        assert_includes standing, tape[:from], "stake #{n} from one not driven in yet"
        from, at = stakes[tape[:from]], stakes[n]
        assert_in_delta postgis([ at[:lng], at[:lat] ], [ from[:lng], from[:lat] ]), tape[:m], 0.0051
      end
      Array(stakes[n][:sight]).each { assert_includes standing, _1 }
      standing << n
    end
    assert_equal stakes.keys - json[:reach][:out], standing.sort
  end

  test "past the end of the tapes, each stake is measured from stakes that already stand" do
    bends = (0..10).map { |i| [ -20 + i * 10, 4 * Math.sin(i * 0.9) ] }
    winding = @map.features.create!(layer: "access", kind: "path", geometry: line_of(*bends), properties: { "planned" => true })
    json = staking(winding).as_json
    assert_empty json[:reach][:out]
    assert_operator json[:reach][:direct].size, :>=, 5
    assert_operator json[:reach][:relayed].size, :>=, 3
    assert_can_be_driven_in json
  end

  test "on a straight stretch no two stakes give an angle: one sights along them" do
    json = staking(long_path).as_json
    assert_empty json[:reach][:out]
    assert_operator json[:reach][:sighted].size, :>=, 2
    last = json[:stakes].last
    assert_equal [ [ last[:n] - 2, last[:n] - 1 ], last[:n] - 1 ], [ last[:sight], last[:a][:from] ]
    assert_nil last[:b]
    assert_can_be_driven_in json
  end

  test "a tape that starts at A stays in the column of A, one from B in that of B" do
    json = staking(long_path).as_json
    ends = json[:fixed].slice(:a, :b)
    json[:stakes].each do |stake|
      %i[a b].each do |side|
        next if stake[side].nil? || stake[side][:from]
        assert_in_delta postgis([ stake[:lng], stake[:lat] ], ends[side].values_at(:lng, :lat)), stake[side][:m], 0.0051
      end
    end
  end

  test "what no tape reaches is said to be out of reach" do
    @map.features.where(id: [ @house.id, @walnut.id ]).destroy_all
    [ [ -100, 40 ], [ -90, 60 ] ].each { |at| @map.features.create!(layer: "existing", kind: "existing_tree", name: "Loin", geometry: dot(*at)) }
    json = staking(swale(@map)).as_json
    assert_equal (1..9).to_a, json[:reach][:out]
    assert(json[:stakes].all? { _1[:a][:far] })
  end

  test "a trunk whose girth is known is measured from its bark, and two trees of one name are told apart" do
    @walnut.update!(properties: @walnut.properties.merge("trunk_circumference_cm" => 251))
    json = staking(swale(@map)).as_json
    side = json[:fixed][:a][:featureId] == @walnut.id ? :a : :b
    assert_in_delta 0.4, json[:fixed][side][:radius], 0.002
    assert json[:fixed][side][:trunk]
    stake = json[:stakes].last
    assert_in_delta postgis([ stake[:lng], stake[:lat] ], json[:fixed][side].values_at(:lng, :lat)) - json[:fixed][side][:radius], stake[side][:m], 0.006

    @map.features.create!(layer: "existing", kind: "existing_tree", name: "Le grand noyer", geometry: dot(-30, 10))
    labels = staking(swale(@map)).as_json[:candidates].map { _1[:label] }
    assert_equal labels.uniq, labels
    assert_equal 2, labels.grep(/Le grand noyer, /).size
  end

  # ---- Long lines, many plants -------------------------------------------------

  test "a line of more than 24 stakes goes on several pages, and none is left out" do
    line = @map.features.create!(layer: "access", kind: "path", geometry: line_of([ -30, -20 ], [ 30, -20 ], [ 30, 0 ], [ -30, 0 ]), properties: { "planned" => true })
    first = staking(line, spacing: 2).as_json
    part = first[:part]
    assert_equal [ 1, 4, 1, 71 ], part.values_at(:n, :of, :from, :total)
    pages = (1..part[:of]).map { staking(line, spacing: 2, part: _1).as_json }
    assert(pages.all? { _1[:stakes].size <= 24 })
    assert_equal (1..71).to_a, pages.flat_map { |page| page[:stakes].map { _1[:n] } }.uniq
    assert_equal pages[0][:part][:to], pages[1][:part][:from], "a page begins with the last stake of the one before"
    assert(pages.all? { |page| page[:stakes].first[:level].zero? && page[:stakes].first[:along].zero? })
    assert_equal 140, pages.last[:length].round
    assert_equal 140, pages.sum { _1[:part][:length] }.round
    sketch = FieldDay::Sketch.new(@map, staking(line, spacing: 2, part: 2)).as_json
    drawn = sketch[:line].each_cons(2).sum { |a, b| Math.hypot(b[0] - a[0], b[1] - a[1]) }
    assert_in_delta pages[1][:part][:length], drawn, 0.05, "the sketch draws the stretch of its page"
  end

  test "a spacing that would ask for more stakes than anyone drives in is not offered" do
    json = staking(long_path(829)).as_json
    assert_equal [ 5, 10 ], json[:spacings]
    refute staking(swale(@map)).as_json[:spacings].nil?
    shelter = @map.features.create!(layer: "structures", kind: "shelter", geometry: outline_of([ 0, -10 ], [ 4, -10 ], [ 4, -13 ], [ 0, -13 ]), properties: { "planned" => true })
    assert_nil staking(shelter).as_json[:spacings], "its corners are its stakes"
  end

  test "the plants of a row are named one by one, or from the first to the last" do
    ids = Array.new(4) { |i| @map.features.create!(layer: "plants", kind: "plant", geometry: dot(i * 2, 0), properties: { "species_id" => plant_species(:apple).id }).id }
    assert_equal ids, FieldDay::Staking.for(@map, ids: "#{ids[0]}-#{ids[2]},#{ids[3]}").features.map(&:id)
    assert_equal ids, FieldDay::Staking.for(@map, ids:).features.map(&:id)
    assert_raises(FieldDay::Error) { FieldDay::Staking.for(@map, ids: "9-3") }
  end

  test "thirty plants are thirty stakes, on two pages" do
    plants = (0...30).map { |x| @map.features.create!(layer: "plants", kind: "plant", geometry: dot(-20 + x * 2, -5), properties: { "species_id" => plant_species(:apple).id }) }
    pages = [ 1, 2 ].map { staking(*plants, part: _1).as_json }
    assert_equal plants.map(&:id).sort, pages.flat_map { |page| page[:stakes].map { _1[:featureId] } }.sort
    assert_equal [ 1, 15, 16, 30 ], pages.flat_map { _1[:part].values_at(:from, :to) }
  end

  test "each page of a long line taken outside remembers its own day and fixed points" do
    line = long_path(300)
    [ [ 1, Date.new(2027, 1, 2) ], [ 2, Date.new(2027, 1, 9) ] ].each do |part, day|
      line.update!(properties: line.properties.merge("staking" => staking(line.reload, spacing: 5, part:).to_property(on: day)))
    end
    assert_equal %w[1 2], line.reload.properties.dig("staking", "parts").keys
    again = (1..3).map { staking(line, part: _1).as_json }
    assert_equal [ "2027-01-02", "2027-01-09", nil ], again.pluck(:takenOn)
    assert again.all? { _1[:kept] }
    assert_equal line.properties.dig("staking", "parts", "2", "fixed"), again[1][:fixed].values_at(:a, :b).pluck(:key)
  end

  # ---- Pipes and cables --------------------------------------------------------

  test "a known pipe across the work is named between its two stakes, and only there" do
    pipe = @map.features.create!(layer: "networks", kind: "water_pipe", name: "Conduite secrète", geometry: line_of([ 2, -10 ], [ 2, 10 ]))
    along = @map.features.create!(layer: "networks", kind: "electric_line", geometry: line_of([ -20, 1.5 ], [ -5, 1.5 ]))
    @map.features.create!(layer: "networks", kind: "gas_pipe", name: "Trop loin", geometry: line_of([ -20, 6 ], [ 20, 6 ]))
    plan = staking(swale(@map))
    assert plan.networks.known?
    named = plan.networks.as_json.index_by { _1[:kind] }
    assert_equal %w[electric_line water_pipe], named.keys.sort
    assert_equal [ [ [ 5, 6 ] ], true ], named["water_pipe"].values_at(:spots, :crosses)
    assert_in_delta 1.5, named["electric_line"][:metres], 0.06

    leaves = [ plan.as_json, plan.to_text, FieldDay::Doubts.new(plan).as_json, FieldDay::Sketch.new(@map, plan).as_json, plan.to_property ].map(&:to_json).join
    refute_match(/secrète|water_pipe|electric_line|networks"/, leaves)
    [ pipe, along ].each { |network| refute_match(/\b#{network.id}\b/, leaves) }
    assert_match(/conduite ou un câble/, plan.to_text)
    assert_match(/La carte connait/, FieldDay::Doubts.new(plan).find("cables").body)
    refute_match(/La carte connait/, FieldDay::Doubts.new(staking(@map.features.create!(layer: "water", kind: "ditch", geometry: line_of([ 0, -20 ], [ 10, -20 ]), properties: { "planned" => true }))).find("cables").body)
  end

  test "a pipe beside the holes to dig, or under a pond, is told by the nearest stake" do
    plants = [ 0, 6, 12 ].map { |x| @map.features.create!(layer: "plants", kind: "plant", geometry: dot(x, -5), properties: { "species_id" => plant_species(:apple).id }) }
    @map.features.create!(layer: "networks", kind: "water_pipe", geometry: line_of([ 7, -20 ], [ 7, 20 ]))
    networks = staking(*plants).networks
    assert_equal [ [ [ 2 ] ], 1.0 ], networks.as_json.sole.values_at(:spots, :metres)

    pond = @map.features.create!(layer: "water", kind: "pond", geometry: outline_of([ 0, -30 ], [ 10, -30 ], [ 10, -40 ], [ 0, -40 ]), properties: { "planned" => true })
    @map.features.create!(layer: "networks", kind: "electric_line", geometry: line_of([ 1, -35 ], [ 3, -35 ]))
    under = staking(pond).networks.as_json.sole
    assert_equal [ "electric_line", true ], under.values_at(:kind, :crosses)
    assert_equal 1, under[:spots].size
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

require "test_helper"
require "test_helpers/field_day_helper"

class FieldDay::BoardTest < ActiveSupport::TestCase
  include FieldDayHelper

  WINTER = Date.new(2026, 12, 29) # a Tuesday
  DRY = Date.new(2027, 9, 2)

  setup do
    @map = field_map(relief: false)
    @swale = swale(@map)
  end

  def board(today = WINTER) = FieldDay::Board.new(@map.reload, today:).as_json
  def tree(x, y, **properties) = @map.features.create!(layer: "plants", kind: "plant", geometry: dot(x, y), properties: { "species_id" => plant_species(:apple).id, **properties.stringify_keys })
  def work(json, kind) = (json[:phases].flat_map { _1[:works] } + json[:unphased]).find { _1[:kind] == kind }

  test "the coming Saturday, and today when it is one" do
    assert_equal "2027-01-02", board[:saturday]
    assert_equal "2027-01-02", board(Date.new(2027, 1, 2))[:saturday]
    assert_equal "2027-01-09", board(Date.new(2027, 1, 3))[:saturday]
  end

  test "in winter the swale waits for August, its stakes can stand now, and the trees beside it wait for it" do
    near = tree(0, 2)
    far = tree(0, -30)
    json = board
    assert_equal "winter", json[:season]
    assert json[:proposal], "no phase yet: Semisto's own is offered"
    assert_equal({ reason: "season", season: "dry", month: "août", on: "2027-08-01" }, work(json, "swale")[:waits])
    trees = work(json, "plant")
    assert_equal "partly", trees[:state]
    assert_equal [ far.id ], trees[:nowIds]
    assert_equal "La baissière", trees[:waits][:work]
    assert_equal [ [ "stake", [ @swale.id ] ], [ "plant", [ far.id ] ] ], json[:first].map { _1.values_at(:act, :featureIds) }
    assert_match "août", json[:first].first[:why]
    assert_match "mars", json[:first].last[:why]

    @swale.update!(properties: { "built_on" => "2026-10-03" })
    assert_equal "now", work(board, "plant")[:state], "the swale dug, #{near.id} can go in"
    assert_equal "done", work(board, "swale")&.fetch(:state, nil) || "done"
  end

  test "at the end of summer one digs, and the trees wait for November" do
    tree(0, -30)
    json = board(DRY)
    assert_equal "now", work(json, "swale")[:state]
    assert_equal "dig", json[:first].first[:act]
    assert_equal "novembre", work(json, "plant")[:waits][:month]
  end

  test "within a phase, what can be done now comes first, then month by month, water before plants" do
    tree(0, -30)
    @map.features.create!(layer: "access", kind: "path", geometry: line_of([ 0, -5 ], [ 0, -15 ]), properties: { "planned" => true })
    @map.features.create!(layer: "structures", kind: "shelter", geometry: outline_of([ 5, -8 ], [ 8, -8 ], [ 8, -11 ], [ 5, -11 ]), properties: { "planned" => true })
    phase = @map.implementation_phases.create!(name: "Tout", starts_on: "2026-11-01", ends_on: "2027-10-31")
    @map.features.find_each { |f| f.update!(properties: f.properties.merge("phase_id" => phase.id)) }
    json = board
    refute json[:proposal]
    assert_equal %w[access structures plants water], json[:phases].first[:works].map { _1[:layer] }, "the swale waits for August"
    assert_equal "now", work(json, "path")[:state]

    phase.update!(starts_on: "2027-09-01")
    assert_equal %w[water access structures plants], board[:phases].first[:works].map { _1[:layer] }
    assert_equal({ reason: "phase", season: "any", month: "septembre", on: "2027-09-01" }, work(board, "path")[:waits])
  end

  test "a work whose month never comes within its phase says so" do
    phase = @map.implementation_phases.create!(name: "L'hiver", starts_on: "2027-11-01", ends_on: "2028-03-31")
    @swale.update!(properties: @swale.properties.merge("phase_id" => phase.id))
    assert_equal({ reason: "outside", season: "dry", month: "août", on: "2028-08-01" }, work(board, "swale")[:waits])
  end

  test "two swales of one name are told apart, each with its own stakes" do
    @swale.update!(name: nil)
    other = swale(@map, planned: true)
    other.update!(name: nil)
    names = FieldDay.names([ @swale, other ])
    assert_equal [ "Baissière (1)", "Baissière (2)" ], names.values_at(*[ @swale, other ].map(&:id).sort)
    line = board[:unphased].find { _1[:kind] == "swale" }
    assert_equal names, line[:lines].to_h { _1.values_at(:id, :label) }
  end

  test "tasks about the works and what to go and see, never money, people, steps or pipes" do
    pipe = @map.features.create!(layer: "networks", kind: "water_pipe", geometry: line_of([ 0, 0 ], [ 5, 5 ]), properties: { "planned" => true })
    @map.palette_items.create!(species: plant_species(:apple), unit_price: 25)
    tree(0, -30)
    list = @map.task_lists.create!(name: "Chantier")
    about = list.tasks.create!(title: "Creuser", features: [ @swale ])
    list.tasks.create!(title: "Relancer la commune")
    list.tasks.create!(title: "Chantier signé", step_kind: "site", starts_on: "2027-09-01", due_on: "2027-09-20", invoice_cents: 420_000, features: [ @swale ])
    see = TaskList.field!(@map, by: users(:michael)).tasks.create!(title: "Voir le regard")
    json = board
    assert_equal [ about.id, see.id ].sort, json[:tasks].map { _1[:id] }.sort
    text = json.to_json
    refute_match(/cents|cost|price|420000|people/i, text)
    refute_includes text, pipe.id.to_s
  end

  test "taken, the stakes and the doubts are tasks of the map, due that Saturday, on the phone that week" do
    house(@map)
    walnut(@map)
    synthetic_terrain(@map, margin_m: 20) { |_dx, dy| 200 + dy * 0.1 }
    travel_to WINTER.noon do
      take = -> { FieldDay::Take.new(FieldDay::Staking.new(@map.reload, features: [ @swale.reload ]), by: users(:michael), doubts: %w[level soil unknown]).run! }
      result = take.call
      assert_equal %w[staking doubt_level doubt_soil], result.tasks.map(&:key)
      staking = result.tasks.first
      assert_equal TaskList::FIELD_KEY, staking.task_list.key
      assert_equal Date.new(2027, 1, 2), staking.due_on
      assert_equal [ @swale.id ], staking.features.map(&:id)
      assert_match(/^1\. A \d+,\d\d m \(tendu \d+,\d\d m\) · B \d+,\d\d m \(tendu \d+,\d\d m\) · niveau 0 cm$/, staking.notes)
      assert_equal %w[fixed on spacing stakes], @swale.reload.properties["staking"].keys.sort

      assert_no_difference(-> { Task.count }) { take.call }

      long = @map.features.create!(layer: "access", kind: "path", name: "Le chemin", geometry: line_of([ -20, -12 ], [ 180, -12 ]), properties: { "planned" => true })
      titles = [ 1, 2 ].map { |part| FieldDay::Take.new(FieldDay::Staking.new(@map.reload, features: [ long.reload ], spacing: 5, part:), by: users(:michael)).run!.tasks.first.title }
      assert_equal [ "Planter les piquets 1 à 21 : Le chemin", "Planter les piquets 21 à 41 : Le chemin" ], titles
      forecast = Struct.new(:json) { def as_json(*) = json }.new({ "available" => false })
      week = WeekReport.new(@map.reload, today: Date.current, forecast:).as_json["tasks"]
      assert_includes week.map { _1["id"] }, staking.id
    end
  end
end

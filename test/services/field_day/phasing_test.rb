require "test_helper"
require "test_helpers/field_day_helper"

class FieldDay::PhasingTest < ActiveSupport::TestCase
  include FieldDayHelper

  WINTER = Date.new(2026, 12, 29) # a Tuesday

  setup do
    @map = field_map(relief: false)
    @swale = swale(@map)
    @apple = @map.features.create!(layer: "plants", kind: "plant", geometry: dot(0, -30), properties: { "species_id" => plant_species(:apple).id })
    @bench = @map.features.create!(layer: "structures", kind: "bench", geometry: dot(6, -12), properties: { "planned" => true })
    @hedge = @map.features.create!(layer: "structures", kind: "windbreak", geometry: line_of([ -20, -20 ], [ -20, -30 ]), properties: { "planned" => true })
  end

  def phasing = FieldDay::Phasing.new(@map.reload, by: users(:michael), today: WINTER)
  def json = phasing.as_json
  def kinds(phase) = phase[:works].map { _1[:kind] }
  def state = @map.features.order(:id).map { [ _1.id, _1.properties ] } + @map.tasks.order(:id).map { [ _1.id, _1.due_on ] } + @map.implementation_phases.pluck(:id)

  test "what is shown is what is written, and nothing is written before" do
    shown = nil
    assert_no_changes(-> { state }) { shown = json }
    assert_equal [ %w[bench swale], %w[windbreak], %w[plant] ], shown[:phases].map { kinds(_1) }.map(&:sort)
    made = phasing.keep!(shown[:seen])
    kept = FieldDay::Board.new(@map.reload, today: WINTER).as_json[:phases]
    plain = ->(phases) { phases.map { |p| [ *p.values_at(:name, :startsOn, :endsOn, :count), p[:works].map { |w| w.values_at(:label, :state, :waits, :featureIds) } ] } }
    assert_equal plain.(shown[:phases]), plain.(kept)
    assert_equal kept.map { _1[:id] }, made[:phases]
  end

  test "taken back, the map, the tasks and the earlier phases are exactly as before" do
    earth = @map.implementation_phases.create!(key: "earth", name: "La terre", starts_on: "2027-08-01", ends_on: "2027-10-31")
    list = TaskList.field!(@map, by: users(:michael))
    plant = list.tasks.create!(title: "Planter : Brise-vent", key: "field_plant", due_on: "2027-01-02", features: [ @hedge ])
    stake = list.tasks.create!(title: "Planter les 9 piquets", key: "staking", due_on: "2027-01-02", features: [ @swale ])
    before = state
    shown = json
    assert_equal [ { id: plant.id, title: plant.title, from: "2027-01-02", to: "2027-11-06" } ], shown[:moved]

    made = phasing.keep!(shown[:seen])
    assert_equal [ Date.new(2027, 11, 6), Date.new(2027, 1, 2) ], [ plant.reload.due_on, stake.reload.due_on ]
    assert_equal earth.id, @swale.reload.properties["phase_id"]
    assert_equal({ earth.id => [ @swale.id, @bench.id ].sort }, made[:taken].transform_values(&:sort))

    phasing.take_back!(JSON.parse(made.to_json))
    assert_equal before, state
  end

  test "a plan that changed since is shown again, and phases someone worked on are not taken away" do
    seen = json[:seen]
    @bench.destroy!
    assert_raises(FieldDay::Phasing::Changed) { phasing.keep!(seen) }
    assert_empty @map.implementation_phases.reload

    made = phasing.keep!(json[:seen])
    assert_raises(FieldDay::Phasing::Changed, "kept twice") { phasing.keep!(seen) }
    @map.implementation_phases.reload.first.update!(name: "Le grand chantier")
    assert_no_changes(-> { state }) { assert_raises(FieldDay::Phasing::Changed) { phasing.take_back!(made) } }
  end

  test "pipes and cables take their phase without a word about them" do
    pipe = @map.features.create!(layer: "networks", kind: "water_pipe", name: "Conduite secrète", geometry: line_of([ 0, 0 ], [ 5, 5 ]), properties: { "planned" => true })
    shown = json
    assert_equal 1, shown[:networks]
    refute_includes shown.to_json, pipe.name
    refute_match(/cents|cost/i, shown.to_json)
  end
end

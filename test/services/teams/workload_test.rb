require "test_helper"
require_relative "../../test_helpers/teams_test_helper"

# « La charge de chacun » in hours: the season steps against each member's week.
class Teams::WorkloadTest < ActiveSupport::TestCase
  # A Monday.
  TODAY = Date.new(2027, 2, 1)

  setup do
    @michael, @bob = users(:michael), users(:bob)
    @team = make_team("Design Labs", admin: @michael, members: [ @bob ])
    @team.membership_for(@bob).update!(weekly_minutes: 20 * 60)
    @map = maps(:ahinvaux)
    @map.update!(organization: @team, phase: "design")
  end

  def step(people: { @bob => 40 }, **attributes)
    SeasonSteps.create!(@map, { step_kind: "design", starts_on: TODAY, due_on: TODAY + 25 }.merge(attributes), by: @michael).tap do |task|
      SeasonSteps::Staffing.assign!(task, people.map { |user, hours| { user_id: user.id, minutes: hours * 60 } })
    end
  end

  def note(hours, on:, user: @bob, phase: "design")
    travel_to(on) { @map.time_entries.create!(user:, worked_on: on, minutes: hours * 60, phase:) }
  end

  def load_of(user = @bob, today: TODAY) = Teams::Workload.new(@team, today:).people.find { _1[:userId] == user.id }

  test "a step's hours spread over its working days, against the hours of the month" do
    # Forty hours over eight weeks: twenty in February, twenty in March.
    step(due_on: Date.new(2027, 3, 26))
    february, march = load_of[:months].first(2)
    assert_equal [ "2027-02", 20 * 60, 80 * 60 ], february.values_at(:month, :signedMinutes, :availableMinutes)
    assert_equal [ 20 * 60, 0 ], march.values_at(:signedMinutes, :pencilledMinutes)
    assert_equal 6, load_of[:months].size
  end

  test "someone gets free the Monday after their last half-taken week" do
    assert_equal TODAY.iso8601, load_of[:freeOn], "no step: free now"
    step
    assert_equal "2027-03-01", load_of[:freeOn], "ten hours a week of twenty is half"
    SeasonStepPerson.sole.update!(minutes: 36 * 60)
    assert_equal TODAY.iso8601, load_of[:freeOn], "nine hours a week leaves room"
    assert_nil load_of(@michael)[:freeOn], "nobody knows without weekly hours"
  end

  test "a pencilled step is counted apart, frees nobody later, and vanishes once past" do
    step(forecast: true)
    assert_equal [ 0, 40 * 60 ], load_of[:months].first.values_at(:signedMinutes, :pencilledMinutes)
    assert_equal TODAY.iso8601, load_of[:freeOn]
    assert_empty load_of(today: TODAY + 60)[:steps]
  end

  test "hours noted on the project come off, once, and only from the right phase and person" do
    first = step
    second = step(title: "Suite", due_on: TODAY + 32)
    note(10, on: TODAY + 1)
    note(20, on: TODAY + 2)
    note(15, on: TODAY + 3)
    note(5, on: TODAY - 3)
    note(5, on: TODAY + 1, phase: "implementation")
    note(5, on: TODAY + 1, user: @michael)
    left = load_of(today: TODAY + 7)[:steps].to_h { [ _1[:stepId], _1[:leftMinutes] ] }
    assert_equal({ first.id => 0, second.id => 35 * 60 }, left)
    # The hours a finished step took are not taken again from the next one.
    first.update!(completed: true)
    assert_equal [ 35 * 60 ], load_of(today: TODAY + 7)[:steps].pluck(:leftMinutes)
  end

  test "without noted hours the step advances with the calendar; late, it waits for its hours or a date" do
    step
    assert_equal 20 * 60, load_of(today: TODAY + 14)[:steps].sole[:leftMinutes]
    late = load_of(today: TODAY + 30)[:steps].sole
    assert_equal [ true, 0 ], late.values_at(:late, :leftMinutes)
    note(10, on: TODAY + 3)
    assert_equal 30 * 60, load_of(today: TODAY + 30)[:steps].sole[:leftMinutes]
  end

  test "a planting held on a weekend keeps its hours, outside" do
    step(step_kind: "plant", starts_on: TODAY + 5, due_on: TODAY + 6, people: { @bob => 12 })
    assert_equal 12 * 60, load_of[:months].first[:signedMinutes]
    assert_equal 12 * 60, load_of[:onSiteMinutes]
  end

  test "a project on hold or closed asks nothing" do
    step
    @map.update!(on_hold_since: Time.current)
    assert_empty load_of[:steps]
    @map.update!(on_hold_since: nil, closed_at: Time.current, closed_reason: "other")
    assert_empty load_of[:steps]
  end

  test "the room between two dates leaves the step being edited out" do
    first = step
    range = TODAY..(TODAY + 25)
    assert_equal 40 * 60, Teams::Workload.new(@team, today: TODAY).room(range)[@bob]
    assert_equal 80 * 60, Teams::Workload.new(@team, today: TODAY, except: first).room(range)[@bob]
    assert_nil Teams::Workload.new(@team, today: TODAY).room(range)[@michael]
  end
end

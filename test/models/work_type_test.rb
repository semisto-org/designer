require "test_helper"
require_relative "../test_helpers/teams_test_helper"

# « Types de travail » of a team, next to the eight every team shares (Q01).
class WorkTypeTest < ActiveSupport::TestCase
  setup do
    @team = make_team("Semisto", admin: users(:michael), members: [ users(:bob) ])
    @map = maps(:ahinvaux)
    @map.update!(organization: @team)
  end

  test "a team adds its own type, once, never one of the shared eight" do
    type = @team.work_types.create!(name: "  Animation ")
    assert_equal "Animation", type.name
    assert_equal "team:#{type.id}", type.key
    assert_not @team.work_types.new(name: "animation").valid?
    assert_not @team.work_types.new(name: "Communication").valid?, "a shared type"
    assert_not @team.work_types.new(name: "Vergadering").valid?, "a shared type, in Dutch"
  end

  test "the map offers the shared eight, then its team's active types" do
    @team.work_types.create!(name: "Animation")
    @team.work_types.create!(name: "Ancien", archived_at: Time.current)
    labels = TimeEntry.work_types_for(@map).map { _1[:label] }
    assert_equal [ "Conception", "Gestion de projet", "Réunion", "Terrain et relevés", "Chantier et plantations", "Communication", "Suivi et entretien", "Relecture par un pair", "Animation" ], labels
    assert_equal 8, TimeEntry.work_types_for(maps(:ahinvaux).tap { _1.organization = nil }).size
  end

  test "an hour takes a shared key, a team key or a name, and refuses another team's type" do
    animation = @team.work_types.create!(name: "Animation")
    entry = users(:bob).time_entries.new(map: @map, worked_on: Date.current, minutes: 60, phase: "design")
    entry.work_type_key = "Communication"
    assert entry.valid?
    assert_equal [ "communication", nil ], [ entry.work_type, entry.team_work_type ]

    entry.work_type_key = "team:#{animation.id}"
    assert entry.valid?
    assert_equal "Animation", entry.work_type_label
    assert_equal "team:#{animation.id}", entry.as_json[:workType]

    entry.work_type_key = "Rien de tel"
    assert_not entry.valid?

    other = make_team("Autre", admin: users(:alice)).work_types.create!(name: "Accueil")
    entry.work_type_key = "team:#{other.id}"
    assert_not entry.valid?

    entry.work_type_key = ""
    assert entry.valid?
    assert_nil entry.as_json[:workType]
  end

  test "an archived type is no longer chosen but stays on the hours that carry it" do
    animation = @team.work_types.create!(name: "Animation")
    entry = users(:bob).time_entries.new(map: @map, worked_on: Date.current, minutes: 60, phase: "design")
    entry.work_type_key = "Animation"
    entry.save!
    animation.update!(archived_at: Time.current)
    entry.update!(note: "Toujours là")
    assert_equal "Animation", entry.reload.work_type_label

    fresh = users(:bob).time_entries.new(map: @map, worked_on: Date.current, minutes: 60, phase: "design")
    fresh.work_type_key = "team:#{animation.id}"
    assert_not fresh.valid?
  end

  test "the project sums its hours per type, the untyped ones apart" do
    [ [ "communication", 90 ], [ "communication", 30 ], [ nil, 60 ] ].each do |type, minutes|
      users(:bob).time_entries.create!(map: @map, worked_on: Date.current, minutes:, phase: "design", work_type: type)
    end
    totals = TimeEntry::Envelopes.new(@map).work_types
    assert_equal [ [ "communication", "Communication", 2.0 ], [ nil, nil, 1.0 ] ], totals.map { _1.values_at(:key, :label, :hours) }
    assert_equal 2.0, totals.first[:byPhase]["design"]
  end
end

require "test_helper"

class PlantContributorsTest < ActiveSupport::TestCase
  setup do
    @alder = plant_species(:alder)
    @alice = users(:alice)
    @bob = users(:bob)
    @alice.update!(name: "Alice Van den Berg")
    @alder.update!(proposed_by: @alice, reviewed_by: @bob, reviewed_at: Time.zone.local(2026, 11, 4), review_status: "reviewed")
  end

  def json = PlantContributors.new(PlantSpecies.find(@alder.id)).as_json

  test "the first names and pictures of who added and reviewed a species, and what they did in all" do
    data = json
    assert_not data[:fromSemisto]
    assert_equal [ "Alice", 1, 0 ], data[:addedBy].values_at(:firstName, :added, :reviewed)
    assert_equal [ "Bob", "2026-11-04", 0, 1 ], data[:reviewedBy].values_at(:firstName, :on, :added, :reviewed)
    assert_not_includes data.to_json, "Berg"
    assert_not_includes data.to_json, @alice.email_address
  end

  test "accepted corrections are gathered by person, the same number for the same person" do
    @alder.corrections.create!(user: @alice, field: "height_max_m", proposed_value: "25", note: "x").accept!(@bob)
    @alder.corrections.create!(user: @alice, field: "hardiness_zone", proposed_value: "4", note: "x").accept!(@bob)
    @alder.corrections.create!(user: @bob, field: "spread_max_m", proposed_value: "9", note: "still waiting")
    data = json
    row = data[:correctedBy].sole
    assert_equal %w[height_max_m hardiness_zone], row[:fields]
    assert_equal data[:addedBy][:person], row[:person]
    assert_not_equal data[:reviewedBy][:person], row[:person]
  end

  test "someone discreet, nameless or named by an e-mail address is left out" do
    @alice.update!(credited_in_catalogue: false)
    @alder.corrections.create!(user: @alice, field: "height_max_m", proposed_value: "25", note: "x").accept!(@bob)
    assert_nil json[:addedBy]
    assert_empty json[:correctedBy]
    assert_not json[:fromSemisto]

    @bob.update_columns(name: nil)
    assert_nil json[:reviewedBy]
    @bob.update_columns(name: "bob@example.com")
    assert_nil json[:reviewedBy]
    assert_empty PlantContributors.new(PlantSpecies.find(@alder.id)).first_names[:reviewed_by].to_s
  end

  test "a species from Semisto's lists, and one nobody reviewed yet" do
    @alder.update!(proposed_by: nil)
    assert json[:fromSemisto]
    assert_nil json[:addedBy]
    assert_equal({ added_by: "Semisto", reviewed_by: "Bob" }, PlantContributors.new(PlantSpecies.find(@alder.id)).first_names)

    @alder.update!(review_status: "proposed", proposed_by: @alice)
    assert_nil json[:reviewedBy]
  end
end

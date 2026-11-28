require "test_helper"

class MapChangesTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    @me = users(:michael)
    @other = users(:alice)
    @since = 2.days.ago
  end

  def point = RGeo::Geographic.spherical_factory(srid: 4326).point(4.9, 50.3)

  test "what the others did since the visit, never what I did" do
    old = @map.features.create!(layer: "plants", kind: "tree", name: "Vieux", geometry: point, created_by: @me, created_at: 5.days.ago, updated_at: 5.days.ago)
    old.update!(name: "Vieux noyer", updated_by: @other)
    added = @map.features.create!(layer: "plants", kind: "tree", name: "Neuf", geometry: point, created_by: @other)
    @map.features.create!(layer: "plants", kind: "tree", name: "Le mien", geometry: point, created_by: @me)

    changes = MapChanges.since_visit(@map, @me, @since)
    assert_includes changes[:added], added.id
    assert_includes changes[:changed], old.id
    assert_not_includes changes[:added] + changes[:changed], @map.features.find_by(name: "Le mien").id
    assert_includes changes[:people].map { _1[:id] }, @other.id
    assert_not_includes changes[:people].map { _1[:id] }, @me.id
  end

  test "nothing to say after a short absence, or when nothing changed" do
    assert_nil MapChanges.since_visit(@map, @me, 5.minutes.ago)
    assert_nil MapChanges.since_visit(@map, @me, nil)
  end
end

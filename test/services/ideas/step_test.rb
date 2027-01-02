require "test_helper"

class Ideas::StepTest < ActiveSupport::TestCase
  include ActionCable::TestHelper

  POINT = { "type" => "Point", "coordinates" => [ 4.907, 50.341 ] }.freeze

  setup do
    @map = maps(:ahinvaux)
    @map.features.destroy_all
    @plan = @map.variants.create!(name: "Projet 1")
    @other = @map.variants.create!(name: "Projet 2")
  end

  def draw(kind = "bench", variant: @other, by: users(:michael), **properties)
    @map.features.create!(layer: "structures", kind:, geometry: POINT, variant:, properties: { "planned" => true }.merge(properties.stringify_keys), created_by: by, updated_by: by)
  end

  def step(act, token: SecureRandom.uuid, by: users(:michael)) = Ideas::Step.new(map: @map, user: by).call(token:, act: act.stringify_keys)

  # All that makes the project: its elements, its ideas, its tasks.
  def land
    [ @map.features.order(:id).map { |f| f.as_geojson.deep_dup.tap { _1[:properties].except!("lockVersion", "updatedAt") } },
      @map.variants.reload.map { _1.as_json.except(:position) }, @map.tasks.order(:id).map { [ _1.id, _1.title, _1.key, _1.task_features.map(&:map_feature_id) ] } ]
  end

  test "thrown away and taken back: the same elements, not those deleted before" do
    draw
    deleted = draw("table")
    deleted.trash!
    draw("pergola", variant: nil)
    before = land

    result = step({ do: "throw", id: @other.id })
    assert_equal 1, result.removed.size
    assert_equal [ @plan ], @map.variants.reload.to_a
    assert_equal %w[pergola], @map.features.pluck(:kind)

    assert_equal result.removed, step({ do: "back", id: @other.id }).features.map(&:id)
    assert_equal before, land
    assert deleted.reload.trashed?
  end

  test "the task tied to an element goes and comes back with its idea" do
    pond = @map.features.create!(layer: "water", kind: "swale", variant: @other, properties: { "planned" => true }, geometry: { "type" => "LineString", "coordinates" => [ [ 4.907, 50.341 ], [ 4.908, 50.341 ] ] })
    Earthworks::RainCheck.add!(pond, by: users(:michael))
    before = land
    assert_equal 1, before.last.size

    step({ do: "throw", id: @other.id })
    assert_empty @map.tasks.reload
    step({ do: "back", id: @other.id })
    assert_equal before, land
  end

  test "the plan itself thrown away leaves its place to another, and takes it again when that is taken back" do
    before = land
    thrown = step({ do: "throw", id: @plan.id })
    assert thrown.retained
    assert @other.reload.retained?
    step({ do: "back", id: @plan.id, retained: true })
    assert_equal before, land

    # From the menu, later on: the plan of today stays.
    step({ do: "throw", id: @plan.id })
    step({ do: "back", id: @plan.id })
    assert @other.reload.retained?
  end

  test "sent twice, done once" do
    token = SecureRandom.uuid
    draw
    first = assert_difference(-> { MapVariant.count }, 1) { step({ do: "begin", from: @other.id }, token:) }
    again = assert_no_difference(-> { MapVariant.count }) { step({ do: "begin", from: @other.id }, token:) }
    assert_equal first.to_h, again.to_h
  end

  test "the first other idea, taken back: the plan has no name again, and its elements are where they were" do
    @map.variants.destroy_all
    draw(variant: nil)
    before = land
    made = step({ do: "begin" })
    assert_equal made.plan, @map.variants.retained.pick(:id)
    after = land

    step({ do: "throw", id: made.idea, plan: made.plan, own: true })
    assert_equal before, land
    step({ do: "back", id: made.idea, plan: made.plan })
    assert_equal after, land
  end

  test "taking back « another idea » never takes what someone else drew in it" do
    made = step({ do: "begin", from: @other.id })
    draw(variant: MapVariant.find(made.idea), by: users(:alice))
    error = assert_raises(Ideas::Step::Refused) { step({ do: "throw", id: made.idea, own: true }) }
    assert_equal I18n.t("relief_ideas.refused.others_drew"), error.message
    assert_equal 1, MapVariant.find(made.idea).features.count
  end

  test "the one kept and its name go back, unless someone has settled it since" do
    step({ do: "keep", id: @other.id })
    assert @other.reload.retained?
    step({ do: "keep", id: @plan.id, was: @other.id })
    assert @plan.reload.retained?

    third = @map.variants.create!(name: "Projet 3")
    step({ do: "keep", id: @other.id })
    third.retain!
    assert_raises(Ideas::Step::Refused) { step({ do: "keep", id: @plan.id, was: @other.id }) }
    assert third.reload.retained?

    step({ do: "name", id: @other.id, name: "Verger bas" })
    step({ do: "name", id: @other.id, name: "Projet 2", was: "Verger bas" })
    assert_equal "Projet 2", @other.reload.name
    @other.update!(name: "Le bas")
    assert_raises(Ideas::Step::Refused) { step({ do: "name", id: @other.id, name: "Verger bas", was: "Projet 2" }) }
    assert_raises(ActiveRecord::RecordInvalid) { step({ do: "name", id: @other.id, name: " " }) }
  end

  test "past thirty days, or with ten others, it does not come back" do
    step({ do: "throw", id: @other.id })
    @map.variants.create!(name: "Idée #{@map.variants.count + 1}") while @map.variants.count < MapVariant::MAX_PER_MAP
    assert_raises(Ideas::Step::Refused) { step({ do: "back", id: @other.id }) }

    @map.variants.last.destroy!
    MapVariant.thrown.update_all(deleted_at: 31.days.ago)
    assert_raises(Ideas::Step::Refused) { step({ do: "back", id: @other.id }) }
    assert_difference(-> { MapVariant.thrown.count }, -1) { MapVariant.purge_thrown }
  end

  test "nothing is drawn in an idea thrown away, nor brought back into it alone" do
    bench = draw
    gone = draw("table")
    gone.trash!
    step({ do: "throw", id: @other.id })
    lost = @map.features.new(layer: "structures", kind: "bench", geometry: POINT, variant_id: @other.id, properties: { "planned" => true })
    assert_not lost.save
    assert_includes lost.errors.full_messages, I18n.t("activerecord.errors.models.map_feature.attributes.base.idea_gone")

    arrange = ->(changes) { Arrangement.new(map: @map, user: users(:michael)).apply!(token: SecureRandom.uuid, changes:) }
    assert_raises(ActiveRecord::RecordInvalid) { arrange.([ { "op" => "restore", "id" => gone.id } ]) }
    # The 2D map, which knows nothing of it, makes it common as when its variant is deleted.
    MapFeature.trashed.find(bench.id).restore!
    assert_nil bench.reload.variant_id
  end

  test "a teammate's page hears of what is done to the ideas" do
    assert_broadcasts(MapActivityChannel.broadcasting_for(@map), 1) { step({ do: "name", id: @other.id, name: "Verger bas" }) }
    assert_broadcasts(MapActivityChannel.broadcasting_for(@map), 1) { step({ do: "throw", id: @other.id }) }
  end
end

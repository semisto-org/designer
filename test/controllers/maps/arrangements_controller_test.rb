require "test_helper"
require_relative "../../test_helpers/billing_test_helper"

# A gesture on the land of the 3D view: several elements in one request, all of it or none.
class Maps::ArrangementsControllerTest < ActionDispatch::IntegrationTest
  include ActionCable::TestHelper
  include BillingTestHelper

  setup do
    sign_in_as users(:michael)
    @map = maps(:ahinvaux)
    @apple = plant_species(:apple)
    @pond = @map.features.create!(layer: "water", kind: "pond", geometry: ring(4.9050, 50.4400), properties: { "depth_m" => 1.2 })
    @ditch = @map.features.create!(layer: "water", kind: "ditch", geometry: line([ 4.9050, 50.4400 ], [ 4.9060, 50.4400 ]))
    @tree = @map.features.create!(layer: "plants", kind: "plant", geometry: point(4.9052, 50.4402), properties: { "species_id" => @apple.id })
  end

  test "moves several elements at once, a followed line keeping what it is tied to" do
    assert_equal @pond.id, @ditch.reload.properties["from_id"]
    assert_broadcasts(MapFeaturesChannel.broadcasting_for(@map), 2) do
      arrange [
        save(@pond, geometry: ring(4.9040, 50.4400)),
        # Its end is carried with the pond, a little outside of it: still its overflow.
        save(@ditch, geometry: line([ 4.9041, 50.4405 ], [ 4.9060, 50.4400 ])).merge(keep_links: true)
      ]
    end
    assert_response :success
    assert_equal [ @pond.id, @ditch.id ], response.parsed_body["features"].pluck("id")
    assert_equal @pond.id, @ditch.reload.properties["from_id"]
    assert_equal users(:michael), @pond.reload.updated_by
    assert_in_delta 4.9040, @pond.geometry.exterior_ring.points.first.x, 1e-3
  end

  test "taken back, geometry and properties are exactly what they were" do
    before = [ @pond, @ditch, @tree ].map { fingerprint(_1) }
    states = [ @pond, @ditch, @tree ].map { |f| { geometry: f.geometry_geojson, properties: f.reload.properties, tags: f.tags } }
    arrange [ save(@pond, geometry: ring(4.9042, 50.4401)), save(@ditch, geometry: line([ 4.90, 50.43 ], [ 4.901, 50.43 ])), save(@tree, geometry: point(4.9, 50.43), properties: { species_id: @apple.id, note: "x" }) ]
    assert_response :success
    assert_not_equal before, [ @pond, @ditch, @tree ].map { fingerprint(_1) }

    arrange([ @pond, @ditch, @tree ].zip(states).map { |f, state| save(f.reload, **state).merge(keep_links: true) }, token: "back")
    assert_response :success
    assert_equal before, [ @pond, @ditch, @tree ].map { fingerprint(_1) }
  end

  # « Annuler » of a pond: « aller voir l'eau après l'averse » is about nothing any more.
  test "the check after the downpour goes with its work and comes back with it, the same" do
    before = checks
    arrange [ { op: "create", key: "new", feature: { layer: "water", kind: "pond", geometry: ring(4.9040, 50.4400) } } ], token: "draw"
    pond = response.parsed_body["keys"]["new"]
    drawn = checks
    assert_equal [ 1, 1 ], drawn.map(&:size)

    3.times do |i|
      arrange [ { op: "trash", id: pond } ], token: "undo-#{i}"
      assert_equal before, checks, "neither the task nor the list made for it"
      arrange [ { op: "restore", id: pond } ], token: "redo-#{i}"
      assert_equal drawn, checks, "the same task: its number, its words, its place"
    end
    # The same gesture sent twice changes nothing more.
    arrange [ { op: "restore", id: pond } ], token: "redo-2"
    assert_equal drawn, checks
  end

  test "a check that someone made theirs stays when its work goes" do
    {
      ticked: { completed: true }, renamed: { title: "Voir la mare" }, dated: { due_on: "2027-02-06" }, given: { assignee_id: users(:michael).id },
      noted: { notes: "Prendre les bottes" }, tagged: { tags: [ "eau" ] }, shared: { feature_ids: [ @pond.id ] }
    }.each do |word, change|
      arrange [ { op: "create", key: "new", feature: { layer: "water", kind: "swale", geometry: line([ 4.9040, 50.4400 ], [ 4.9050, 50.4400 ]) } } ], token: "draw-#{word}"
      swale = response.parsed_body["keys"]["new"]
      task = Earthworks::RainCheck.for_feature(MapFeature.find(swale))
      change = change.merge(feature_ids: [ swale, @pond.id ]) if word == :shared
      patch map_task_path(@map, task), params: { task: change }, as: :json
      assert_response :success, word
      arrange [ { op: "trash", id: swale } ], token: "undo-#{word}"
      assert Task.exists?(task.id), "#{word}: it is theirs"
      arrange [ { op: "restore", id: swale } ], token: "redo-#{word}"
      assert_equal 1, Task.where(key: "rain_check").about([ swale ]).count, "#{word}: never a second one"
      task.destroy!
    end
  end

  test "a check that someone deleted does not come back with the work" do
    arrange [ { op: "create", key: "new", feature: { layer: "water", kind: "pond", geometry: ring(4.9040, 50.4400) } } ], token: "draw"
    pond = response.parsed_body["keys"]["new"]
    Task.where(key: "rain_check").sole.destroy!
    arrange [ { op: "trash", id: pond } ], token: "undo"
    arrange [ { op: "restore", id: pond } ], token: "redo"
    assert_empty Task.where(key: "rain_check")
  end

  test "an element someone changed since stops the whole gesture, and says who" do
    version = @pond.lock_version
    @pond.update!(name: "La mare d'Alice", updated_by: users(:alice))
    arrange [ save(@tree, geometry: point(4.9, 50.43)), { op: "save", id: @pond.id, lock_version: version, feature: { geometry: ring(4.9, 50.43) } } ]
    assert_response :conflict
    conflict = response.parsed_body["conflicts"].sole
    assert_equal [ @pond.id, "changed", users(:alice).name, false ], conflict.values_at("id", "reason", "by", "own")
    assert_equal "La mare d'Alice", conflict.dig("feature", "properties", "name")
    assert_in_delta 4.9052, @tree.reload.geometry.x, 1e-9
    assert_not IdempotentRequest.exists?(user: users(:michael))

    # Without a version, the person has decided: theirs goes through.
    arrange [ { op: "save", id: @pond.id, feature: { geometry: ring(4.9, 50.43) } } ], token: "sure"
    assert_response :success
    assert_equal "La mare d'Alice", @pond.reload.name
  end

  test "an element gone meanwhile is said gone; one already deleted needs no deleting" do
    @pond.trash!(by: users(:alice))
    arrange [ save(@pond, geometry: ring(4.9, 50.43)) ]
    assert_response :conflict
    conflict = response.parsed_body["conflicts"].sole
    assert_equal [ "gone", nil, users(:alice).name ], conflict.values_at("reason", "feature", "by")
    # As the bin has it: the page no longer knows the element it asks about.
    assert_equal [ @pond.id, "pond", @pond.name, "Polygon" ], [ *conflict["was"]["properties"].values_at("id", "kind", "name"), conflict["was"]["geometry"]["type"] ]

    arrange [ { op: "trash", id: @pond.id }, { op: "trash", id: @tree.id, lock_version: @tree.lock_version } ], token: "delete"
    assert_response :success
    assert_equal [ @pond.id, @tree.id ], response.parsed_body["removed"]
    assert_predicate @tree.reload, :trashed? if MapFeature.trashed.exists?(@tree.id)
  end

  test "deleted together and brought back together, with their numbers" do
    ids = [ @pond.id, @ditch.id, @tree.id ]
    before = MapFeature.find(ids).map { fingerprint(_1) }
    arrange ids.map { |id| { op: "trash", id: } }
    assert_equal 0, MapFeature.where(id: ids).count
    arrange ids.map { |id| { op: "restore", id: } }, token: "back"
    assert_response :success
    assert_equal before, MapFeature.find(ids).map { fingerprint(_1) }
  end

  test "a copy brings the composition of its patch, and is named in the answer" do
    patch = @map.features.create!(layer: "plants", kind: "patch", geometry: ring(4.9055, 50.4405))
    patch.patch_items.create!(species: @apple, density: 0.5)
    arrange [ { op: "create", key: "a", copy_of: patch.id, feature: { layer: "plants", kind: "patch", geometry: ring(4.9065, 50.4405) } } ]
    assert_response :success
    copy = MapFeature.find(response.parsed_body.dig("keys", "a"))
    assert_equal [ [ @apple.id, 0.5 ] ], copy.patch_items.map { [ _1.species_id, _1.density.to_f ] }
    assert_equal users(:michael), copy.created_by

    arrange [ { op: "create", key: "b", items: [ { species_id: @apple.id, density: 1 } ], feature: { layer: "plants", kind: "patch", geometry: ring(4.9075, 50.4405) } } ], token: "own"
    assert_equal 1, MapFeature.find(response.parsed_body.dig("keys", "b")).patch_items.count
  end

  test "the same thing in another idea knows what it was first made from, and only the comparison is told" do
    first, second = %w[A B].map { @map.variants.create!(name: _1) }
    feature = ->(idea) { { layer: "structures", kind: "bench", geometry: point(4.9052, 50.4402), variant_id: idea.id, properties: { planned: true } } }
    bench = @map.features.create!(**feature.(first))
    arrange [
      { op: "create", key: "twin", feature: feature.(second), copy_of: bench.id, twin: true },
      { op: "create", key: "its_twin", feature: feature.(first), copy_of: "twin", twin: true },
      { op: "create", key: "beside", feature: feature.(first), copy_of: bench.id }
    ]
    assert_response :success
    assert_no_match(/origin/, response.body)
    assert_equal [ bench.id, bench.id, nil ], response.parsed_body["keys"].values_at("twin", "its_twin", "beside").map { MapFeature.find(_1).origin_id }
    snapshot = Collab::PublicSnapshot.new(@map, { "layers" => %w[structures], "variant_ids" => [ first.id, second.id ], "planned" => true }).build
    assert_no_match(/origin_id/, snapshot.to_json)
  end

  test "what grows in a patch is changed whole, and taken back to the very same rows" do
    patch, was = patch_of([ @apple, 0.5 ], [ plant_species(:strawberry), nil ])
    before = [ rows(patch), fingerprint(patch) ]
    lock = patch.reload.lock_version
    now = [ was.first.merge(density: 0.25), { species_id: plant_species(:comfrey).id, variety_id: nil, density: 0.475 } ]
    arrange [ save(patch).merge(items: now, items_were: was) ]
    assert_response :success
    assert_equal [ [ @apple.id, 0.25 ], [ plant_species(:comfrey).id, 0.475 ] ], patch.patch_items.reload.map { [ _1.species_id, _1.density.to_f ] }
    assert_equal rows(patch).first.first, before.first.first.first, "the line that stays keeps its row"
    told = response.parsed_body["features"].sole["properties"]
    assert_equal lock + 1, told["lockVersion"], "whoever has the patch open is told that it changed"
    assert_equal %w[species_id variety_id strata density count position], told["items"].first.keys

    arrange [ save(patch).merge(items: was, items_were: told["items"]) ], token: "undo"
    assert_response :success
    assert_equal before.first.map { _1.drop(1) }, rows(patch).map { _1.drop(1) }
    assert_equal before.last, fingerprint(patch)
  end

  test "someone changed the same patch on its sheet: nothing is saved, the person is asked" do
    patch, was = patch_of([ @apple, 0.5 ])
    asked = save(patch).merge(items: [ was.first.merge(density: 1) ], items_were: was)
    patch.patch_items.first.update!(density: 0.7)
    arrange [ asked ]
    assert_response :conflict
    conflict = response.parsed_body["conflicts"].sole
    assert_equal [ "changed", 0.7 ], [ conflict["reason"], conflict.dig("feature", "properties", "items", 0, "density") ]
    assert_equal 0.7, patch.patch_items.reload.sole.density.to_f

    # Kept all the same, from what it is now.
    arrange [ asked.merge(items_were: conflict.dig("feature", "properties", "items")) ], token: "mine"
    assert_response :success
    assert_equal 1, patch.patch_items.reload.sole.density.to_i
  end

  test "a line that cannot grow there refuses the whole gesture" do
    patch, was = patch_of([ @apple, 0.5 ])
    arrange [ save(@tree, name: "Le pommier"), save(patch).merge(items: [ { species_id: @apple.id, density: 0 } ], items_were: was) ]
    assert_response :unprocessable_entity
    assert_equal 0.5, patch.patch_items.reload.sole.density.to_f
    assert_nil @tree.reload.name
  end

  test "a copy changed before it was sent has its own composition, not the first one's" do
    patch, was = patch_of([ @apple, 0.5 ])
    arrange [ { op: "create", key: "a", copy_of: patch.id, items: [ was.first.merge(density: 0.9) ], feature: { layer: "plants", kind: "patch", geometry: ring(4.9065, 50.4405) } } ]
    assert_response :success
    assert_equal [ 0.9 ], MapFeature.find(response.parsed_body.dig("keys", "a")).patch_items.map { _1.density.to_f }
  end

  test "a pond copied with its ditch: the copy of the ditch leaves the copy of the pond" do
    arrange [
      { op: "create", key: "-1", feature: { layer: "water", kind: "pond", geometry: ring(4.9150, 50.4400), properties: { depth_m: 1.2 } } },
      { op: "create", key: "-2", keep_links: true, feature: { layer: "water", kind: "ditch", geometry: line([ 4.9150, 50.4400 ], [ 4.9160, 50.4400 ]), properties: { from_id: -1 } } }
    ]
    assert_response :success
    keys = response.parsed_body["keys"]
    assert_equal keys["-1"], @map.features.find(keys["-2"]).properties["from_id"]
  end

  test "a pond copied with the mounds its soil goes to: the copy's soil goes to theirs" do
    mound = @map.features.create!(layer: "structures", kind: "mound", geometry: ring(4.9070, 50.4400))
    copy = ->(key, of, **properties) { { op: "create", key:, copy_of: of.id, feature: { layer: of.layer, kind: of.kind, geometry: of.geometry_geojson, properties: } } }
    arrange [ copy.("-1", mound), copy.("-2", @pond, depth_m: 1.2, topsoil_to: [ { to: "-1", m3: 4 }, { to: mound.id } ], subsoil_to: "-1") ]
    assert_response :success
    made = response.parsed_body["keys"]
    pond = MapFeature.find(made["-2"])
    assert_equal [ [ made["-1"], mound.id ], made["-1"] ], [ pond.properties["topsoil_to"].pluck("to"), pond.properties["subsoil_to"] ]
  end

  test "sent again after a lost answer, it is done once" do
    copy = [ { op: "create", key: "a", feature: { layer: "structures", kind: "bench", geometry: point(4.906, 50.44) } }, { op: "trash", id: @tree.id } ]
    arrange copy
    first = response.parsed_body
    assert_no_difference(-> { MapFeature.unscoped.count }) { arrange copy }
    assert_response :success
    assert_equal first["keys"], response.parsed_body["keys"]
    assert_equal [ @tree.id ], response.parsed_body["removed"]
  end

  test "one element refused, nothing is saved" do
    arrange [ save(@pond, geometry: ring(4.9, 50.43)), save(@tree, geometry: point(4.9, 50.43), properties: { species_id: 0 }) ]
    assert_response :unprocessable_entity
    assert_predicate response.parsed_body["message"], :present?
    assert_in_delta 4.9050, @pond.reload.geometry.exterior_ring.points.first.x, 1e-3
  end

  test "an element of another map is not there, whoever asks" do
    other = Map.create!(name: "Ailleurs", owner: users(:michael), region: regions(:wallonia))
    pond = other.features.create!(layer: "water", kind: "pond", geometry: ring(4.9, 50.43), name: "Secret")
    [ save(pond, geometry: ring(4.91, 50.43)), { op: "trash", id: pond.id }, { op: "restore", id: pond.id } ].each_with_index do |change, i|
      arrange [ change ], token: "t#{i}"
      assert_response :conflict
      assert_not_includes response.body, "Secret"
    end
    assert_in_delta 4.9, pond.reload.geometry.exterior_ring.points.first.x, 1e-3
  end

  test "a viewer, a stranger, an archived map or a plan over its limit arranges nothing" do
    move = [ save(@tree, geometry: point(4.9, 50.43)) ]
    @map.archive!
    arrange move
    assert_response :forbidden
    @map.update!(archived_at: nil)
    Map.create!(name: "Plus ancienne", owner: users(:michael), region: regions(:wallonia), created_at: 1.year.ago)
    with_billing { arrange move }
    assert_response :forbidden
    sign_in_as map_memberships(:ahinvaux_viewer).user
    arrange move
    assert_response :forbidden
    sign_in_as User.create!(name: "Passant", email_address: "passant@example.org")
    arrange move
    assert_response :not_found
    assert_in_delta 4.9052, @tree.reload.geometry.x, 1e-9
  end

  test "what someone deleted is brought back and put where one had it, in one gesture" do
    delete map_feature_path(@map, @tree), as: :json
    arrange [ { op: "restore", id: @tree.id }, { op: "save", id: @tree.id, feature: { geometry: point(4.906, 50.351), name: "Le revenant" } } ]
    assert_response :success
    back = MapFeature.find(@tree.id)
    assert_equal [ "Le revenant", 4.906 ], [ back.name, back.geometry.x ]
    # Without bringing it back, it is gone: the person is asked.
    delete map_feature_path(@map, @tree), as: :json
    arrange [ { op: "save", id: @tree.id, feature: { name: "Fantôme" } } ], token: "again"
    assert_response :conflict
    assert_equal "gone", response.parsed_body["conflicts"][0]["reason"]
  end

  test "a long way back in one gesture: brought back and changed, tied to what is made with it, taken away" do
    @ditch.trash!(by: users(:michael))
    arrange [
      { op: "create", key: "-1", feature: { layer: "water", kind: "pond", geometry: ring(4.9150, 50.4400) } },
      { op: "restore", id: @ditch.id },
      { op: "save", id: @ditch.id, keep_links: true, feature: { name: "Le fossé", properties: @ditch.properties.merge("from_id" => "-1") } },
      { op: "trash", id: @pond.id }
    ]
    assert_response :success
    ditch = MapFeature.find(@ditch.id)
    assert_equal [ "Le fossé", response.parsed_body.dig("keys", "-1") ], [ ditch.name, ditch.properties["from_id"].to_i ]
    assert_equal [ @pond.id ], response.parsed_body["removed"]
  end

  test "nothing to do, too much, or no known gesture is refused" do
    arrange []
    assert_response :bad_request
    arrange [ { op: "erase", id: @tree.id } ]
    assert_response :bad_request
    arrange Array.new(Arrangement::LIMIT + 1) { { op: "trash", id: @tree.id } }
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["message"], Arrangement::LIMIT.to_s
  end

  test "the species of a hedge are chosen, copied and given back like those of a patch" do
    hedge = @map.features.create!(layer: "structures", kind: "hedge", geometry: line([ 4.9050, 50.4401 ], [ 4.9056, 50.4401 ]), properties: { "rows" => 2, "spacing_m" => 1 })
    species = [ @apple, plant_species(:alder) ].map { |one| { species_id: one.id, variety_id: nil, strata: nil, density: nil, count: nil } }
    chosen = species.each_with_index.map { |one, i| one.merge(position: i + 1) }
    arrange [ { op: "save", id: hedge.id, lock_version: hedge.lock_version, feature: {}, items: chosen, items_were: [] } ], token: "chosen"
    assert_response :success
    assert_equal chosen, Arrangement.composition(hedge.reload)
    assert_equal [ @apple.id, plant_species(:alder).id ], response.parsed_body["features"].first.dig("properties", "items").map { _1["species_id"] }

    arrange [ { op: "create", key: "-5", copy_of: hedge.id, feature: { layer: "structures", kind: "hedge", geometry: line([ 4.9050, 50.4403 ], [ 4.9056, 50.4403 ]), properties: {} } } ], token: "copied"
    assert_equal chosen, Arrangement.composition(@map.features.find(response.parsed_body["keys"]["-5"]))

    arrange [ { op: "save", id: hedge.id, lock_version: hedge.reload.lock_version, feature: {}, items: [], items_were: chosen } ], token: "undone"
    assert_response :success
    assert_empty hedge.reload.patch_items
  end

  # ---- What an AI proposed, decided on the land

  test "a proposal is accepted, taken back and accepted again, its check after the downpour with it" do
    before = checks
    pond = proposal(layer: "water", kind: "pond", geometry: ring(4.9040, 50.4400))
    was = fingerprint(pond)

    arrange [ save(pond, status: "active") ], token: "yes"
    assert_response :success
    assert_equal [ "active", "ai", "It keeps the winter water." ], pond.reload.values_at(:status, :source, :rationale)
    accepted = checks
    assert_equal [ 1, 1 ], accepted.map(&:size)

    arrange [ save(pond, status: "draft") ], token: "undo"
    assert_equal was, fingerprint(pond), "a proposal again, to the last bit"
    assert_equal before, checks

    arrange [ save(pond, status: "active") ], token: "redo"
    assert_equal accepted, checks, "the same task, not another one"
  end

  test "a proposal moved first stays a proposal until a person accepts it" do
    tree = proposal(layer: "plants", kind: "plant", geometry: point(4.9052, 50.4402), properties: { "species_id" => @apple.id })
    arrange [ save(tree, geometry: point(4.9053, 50.4402)) ], token: "moved"
    assert_response :success
    assert_equal "draft", tree.reload.status
    assert_not_includes @map.features.active, tree
  end

  test "a proposal refused is kept for the AI to read, not thrown in the bin, and comes back a proposal" do
    tree = proposal(layer: "plants", kind: "plant", geometry: point(4.9052, 50.4402), properties: { "species_id" => @apple.id })
    was = fingerprint(tree)
    2.times do |i|
      arrange [ { op: "trash", id: tree.id, lock_version: tree.reload.lock_version } ], token: "no-#{i}"
      assert_response :success
      assert_equal [ tree.id ], response.parsed_body["removed"]
      assert_equal [ "rejected", nil ], MapFeature.unscoped.find(tree.id).values_at(:status, :deleted_at)

      arrange [ { op: "restore", id: tree.id } ], token: "back-#{i}"
      assert_response :success
      assert_equal was, fingerprint(tree)
    end
  end

  test "a proposal a colleague refused meanwhile is not accepted over them" do
    tree = proposal(layer: "plants", kind: "plant", geometry: point(4.9052, 50.4402), properties: { "species_id" => @apple.id })
    asked = save(tree, status: "active")
    tree.update!(status: "rejected", updated_by: users(:alice))
    arrange [ asked ]
    assert_response :conflict
    assert_equal [ [ "gone", users(:alice).name ] ], response.parsed_body["conflicts"].map { _1.values_at("reason", "by") }
    assert_equal "rejected", tree.reload.status
  end

  private
    # A patch, and its composition as the page has it.
    def patch_of(*lines)
      patch = @map.features.create!(layer: "plants", kind: "patch", geometry: ring(4.9055, 50.4405))
      lines.each { |species, density| patch.patch_items.create!(species:, density:) }
      [ patch, Arrangement.composition(patch.reload) ]
    end

    def rows(patch) = patch.patch_items.reload.zip(Arrangement.composition(patch)).map { |row, line| [ row.id, *line.values ] }

    def proposal(**attributes) = @map.features.create!(status: "draft", source: "ai", rationale: "It keeps the winter water.", **attributes)

    def arrange(changes, token: "gesture")
      post map_arrangement_path(@map), params: { arrangement: { token:, changes: } }, as: :json
    end

    # The tasks « après l'averse » and their list, every column.
    def checks = [ TaskList.where(key: "rain_checks"), Task.where(key: "rain_check") ].map { |rows| rows.order(:id).map(&:attributes) }

    def save(feature, **columns) = { op: "save", id: feature.id, lock_version: feature.reload.lock_version, feature: columns }

    # What the database holds, to the last bit.
    def fingerprint(feature)
      MapFeature.unscoped.where(id: feature.id).pick(Arel.sql("md5(ST_AsEWKB(geometry)::text || properties::text || coalesce(name, '') || tags::text || kind || layer || status)"))
    end

    def point(lng, lat) = { type: "Point", coordinates: [ lng, lat ] }
    def line(*points) = { type: "LineString", coordinates: points }

    def ring(lng, lat)
      d = 0.0001
      { type: "Polygon", coordinates: [ [ [ lng - d, lat - d ], [ lng + d, lat - d ], [ lng + d, lat + d ], [ lng - d, lat + d ], [ lng - d, lat - d ] ] ] }
    end
end

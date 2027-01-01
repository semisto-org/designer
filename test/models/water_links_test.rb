require "test_helper"

# A pipe, ditch or swale knows what it connects: its ends snap to the tank,
# pond or roof they are drawn on, and the person can change them.
class WaterLinksTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    @tank = @map.features.create!(layer: "water", kind: "water_tank", geometry: { "type" => "Point", "coordinates" => [ 4.95, 50.3 ] },
                                  properties: { "tank_type" => "ibc", "above_ground_m" => 2 })
    @bed = @map.features.create!(layer: "structures", kind: "raised_bed", geometry: square(4.9505, 50.2998))
  end

  def line(*coordinates) = { "type" => "LineString", "coordinates" => coordinates }

  # About 1 m east of the tank, then into the raised bed.
  def pipe(**attrs)
    @map.features.create!(layer: "water", kind: "irrigation_line", geometry: line([ 4.950012, 50.3 ], [ 4.95052, 50.29985 ]), **attrs)
  end

  def square(lng, lat, size: 0.0001)
    { "type" => "Polygon", "coordinates" => [ [ [ lng, lat ], [ lng + size, lat ], [ lng + size, lat + size ], [ lng, lat + size ], [ lng, lat ] ] ] }
  end

  test "the library marks the lines that carry water" do
    assert_equal %w[irrigation_line overflow_pipe swale ditch water_pipe gutter].sort, MapElements.link_kinds.sort
  end

  test "the ends of a new line snap to the elements they are drawn on" do
    link = pipe
    assert_equal @tank.id, link.properties["from_id"]
    assert_equal @bed.id, link.properties["to_id"]
  end

  test "an end drawn away from everything stays loose" do
    link = @map.features.create!(layer: "water", kind: "ditch", geometry: line([ 4.96, 50.31 ], [ 4.961, 50.311 ]))
    refute link.properties.key?("from_id")
    refute link.properties.key?("to_id")
  end

  test "the person's choice wins, until the line is reshaped" do
    link = pipe
    pond = @map.features.create!(layer: "water", kind: "pond", geometry: square(4.97, 50.32))
    link.update!(properties: link.properties.merge("to_id" => pond.id))
    assert_equal pond.id, link.reload.properties["to_id"]

    link.update!(name: "Goutte-à-goutte")
    assert_equal pond.id, link.reload.properties["to_id"], "a save that does not move the line keeps the choice"

    link.update!(geometry: line([ 4.950012, 50.3 ], [ 4.95055, 50.29986 ]))
    assert_equal @bed.id, link.reload.properties["to_id"], "reshaped, its ends are read again"
  end

  test "the end that did not move keeps the element chosen for it" do
    link = pipe
    pond = @map.features.create!(layer: "water", kind: "pond", geometry: square(4.97, 50.32))
    link.update!(properties: link.properties.merge("from_id" => pond.id))
    link.update!(geometry: line([ 4.950012, 50.3 ], [ 4.96, 50.31 ]))
    assert_equal pond.id, link.reload.properties["from_id"]
    refute link.properties.key?("to_id"), "the other end, moved away from the bed, is read again"
  end

  test "carried with what it is tied to, a line keeps both its ends" do
    link = pipe
    link.update!(geometry: line([ 4.96, 50.31 ], [ 4.961, 50.31 ]), keep_links: true)
    assert_equal [ @tank.id, @bed.id ], link.reload.properties.values_at("from_id", "to_id")
  end

  test "a gutter never leaves a roof to reach the same roof" do
    house = @map.features.create!(layer: "existing", kind: "building", geometry: square(4.9510, 50.3000))
    # The tank stands against the wall, 2.6 m from where the hand stopped: closer to the wall than to it.
    tank = @map.features.create!(layer: "water", kind: "water_tank", geometry: { "type" => "Point", "coordinates" => [ 4.951160, 50.30005 ] })
    gutter = @map.features.create!(layer: "water", kind: "gutter", geometry: line([ 4.95105, 50.30005 ], [ 4.951123, 50.30005 ]))
    assert_equal house.id, gutter.properties["from_id"]
    refute gutter.properties.key?("to_id")

    gutter.update!(geometry: line([ 4.95105, 50.30005 ], [ 4.951140, 50.30005 ]))
    assert_equal [ house.id, tank.id ], gutter.reload.properties.values_at("from_id", "to_id")
  end

  test "a blank end means connected to nothing" do
    link = pipe
    link.update!(properties: link.properties.merge("from_id" => nil))
    refute link.reload.properties.key?("from_id")
  end

  test "an end must be an element of the same map, never a pipe nor itself" do
    other = maps(:ahinvaux).features.where.not(id: [ @tank.id, @bed.id ]).first
    outsider = MapFeature.where.not(map_id: @map.id).first
    link = pipe
    if outsider
      link.properties = link.properties.merge("to_id" => outsider.id)
      refute link.valid?
    end
    link.properties = link.properties.merge("to_id" => link.id)
    refute link.valid?
    other_pipe = @map.features.create!(layer: "networks", kind: "water_pipe", geometry: line([ 4.96, 50.31 ], [ 4.961, 50.311 ]))
    link.properties = link.properties.merge("to_id" => other_pipe.id)
    refute link.valid?
    assert other
  end

  test "a line whose tank was deleted can still be renamed and deleted" do
    link = pipe
    @tank.trash!
    link.reload.update!(name: "Goutte-à-goutte")
    assert_equal @tank.id, link.reload.properties["from_id"], "the old end is kept, in case the tank comes back"
    link.trash!
    assert link.reload.trashed?
  end

  test "a pipe can lead its water into a swale or a ditch, anywhere along it" do
    swale = @map.features.create!(layer: "water", kind: "swale", geometry: line([ 4.96, 50.31 ], [ 4.962, 50.31 ]))
    # An overflow from the tank that ends about 1 m north of the swale's middle.
    overflow = @map.features.create!(layer: "water", kind: "overflow_pipe", geometry: line([ 4.950012, 50.3 ], [ 4.961, 50.310008 ]))
    assert_equal @tank.id, overflow.properties["from_id"]
    assert_equal swale.id, overflow.properties["to_id"]

    ditch = @map.features.create!(layer: "water", kind: "ditch", geometry: line([ 4.962, 50.31 ], [ 4.963, 50.309 ]))
    assert_equal swale.id, ditch.properties["from_id"], "a ditch can start from the swale's end"
    assert ditch.valid?
  end

  test "a tank or a pond wins the snap over the swale that runs past it" do
    @map.features.create!(layer: "water", kind: "swale", geometry: line([ 4.9495, 50.3 ], [ 4.9505, 50.3 ]))
    assert_equal @tank.id, pipe.properties["from_id"]
  end

  test "a swale lists the pipes that reach it" do
    swale = @map.features.create!(layer: "water", kind: "swale", geometry: line([ 4.96, 50.31 ], [ 4.962, 50.31 ]))
    overflow = @map.features.create!(layer: "water", kind: "overflow_pipe", geometry: line([ 4.950012, 50.3 ], [ 4.961, 50.310008 ]))
    assert_equal [ overflow.id ], WaterLinks::Report.links_of(swale, @map).pluck(:id)
    report = WaterLinks::Report.new(@map, swale).as_json
    assert_equal [ overflow.id ], report[:links].map { _1[:id] }
    assert report.key?(:from), "the swale keeps its own ends"
  end

  test "an AI draft snaps to a draft tank proposed before it" do
    tank = @map.features.create!(layer: "water", kind: "water_tank", status: "draft", source: "ai",
                                 geometry: { "type" => "Point", "coordinates" => [ 4.98, 50.33 ] })
    link = @map.features.create!(layer: "water", kind: "overflow_pipe", status: "draft", source: "ai",
                                 geometry: line([ 4.98, 50.33 ], [ 4.981, 50.331 ]))
    assert_equal tank.id, link.properties["from_id"]
  end

  test "a tank takes its height above ground" do
    assert_equal 2, @tank.properties["above_ground_m"]
    @tank.properties = @tank.properties.merge("above_ground_m" => 50)
    refute @tank.valid?
  end

  test "a spillway leaves the pond whose edge it is on, and is still to dig with it" do
    edge = { "type" => "Point", "coordinates" => [ 4.9601, 50.31005 ] }
    make = ->(**properties) { @map.features.create!(layer: "water", kind: "spillway", geometry: edge, properties: { "width_m" => 1 }.merge(properties.stringify_keys)) }
    assert_nil make.call.properties["from_id"], "no pond here yet"

    pond = @map.features.create!(layer: "water", kind: "pond", geometry: square(4.96, 50.31), properties: { "planned" => true })
    spillway = make.call
    assert_equal [ pond.id, true ], spillway.properties.values_at("from_id", "planned")
    assert spillway.planned?
    refute make.call(planned: false).planned?, "what the save says wins"

    spillway.update!(geometry: { "type" => "Point", "coordinates" => [ 4.9605, 50.3105 ] })
    refute spillway.properties.key?("from_id"), "carried away from the pond, it is nobody's"
    assert spillway.planned?

    pond.update!(properties: { "built_on" => "2026-09-01" })
    refute make.call.planned?, "on a pond already there, nothing is guessed"
    assert_empty WaterLinks::Report.links_of(pond, @map).pluck(:id) & @map.features.where(kind: "spillway").ids
  end
end

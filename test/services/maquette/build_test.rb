require "test_helper"
require "test_helpers/territories_test_helper"
require "test_helpers/maquette_test_helper"

class Maquette::BuildTest < ActiveSupport::TestCase
  setup do
    team = make_team("Semisto", admin: users(:michael))
    @territory = make_small_commune(team)
    @cx, @cy = corner_of(@territory)
    stub_survey(@cx, @cy)
    @model = @territory.create_model!
  end

  test "builds the commune from the survey, then again without reading it twice" do
    Maquette::Build.new(@model).call
    @model.reload
    assert_equal "ready", @model.status
    assert_equal({ "count" => 1, "measured" => 1 }, @model.metadata["buildings"].slice("count", "measured"))
    assert_equal({ "count" => 1 }, @model.metadata["trees"])
    assert_in_delta 100, @model.metadata["level"], 2

    tile = @model.tile_index.keys.grep(/\Abuildings/).sole.split("/").last(3)
    house = ActiveSupport::Gzip.decompress(@model.tile("buildings", *tile))
    count, ground, flags, _seed, faces = house.unpack("VvCCC")
    assert_equal 1, count
    assert_in_delta 99.8, ground * 0.05, 0.2
    assert_equal [ 1, 2 ], [ flags, faces ], "measured, and two slopes"
    heights = house.byteslice(9..).then { |rest| read_heights(rest, faces) }
    assert_in_delta 8, heights.max - 0, 0.5
    assert_in_delta 5, heights.min, 0.6

    # The pond ends the file: its colour on the photo, then its four corners.
    waters, *colour, rings, points = house.byteslice(-(4 + 4 + 4 + (4 * 12))..).unpack("VC4V")
    assert_equal [ 1, 1, 4 ], [ waters, rings, points ]
    assert_in_delta 120, colour[1], 4
    assert_in_delta 100, house.byteslice(-4..).unpack1("V") * 0.05, 0.4

    tile = @model.tile_index.keys.grep(/\Atrees/).sole.split("/").last(3)
    _count, _x, _y, _ground, height, radius, = ActiveSupport::Gzip.decompress(@model.tile("trees", *tile)).unpack("Vs<2vC6")
    assert_in_delta 12, height / 4.0, 0.5
    assert_in_delta 4, radius / 10.0, 1.2

    ground = Vips::Image.new_from_buffer(@model.tile("ground", *@model.tile_index.keys.grep(%r{\Aground/15}).first.split("/").last(3)), "")
    assert_equal [ 512, 512, 3 ], [ ground.width, ground.height, ground.bands ]

    first = @model.version
    travel 1.hour
    Maquette::Build.new(@model).call
    assert_requested @terrain_zip, times: 1
    assert_requested @surface_zip, times: 1
    assert_not_equal first, @model.reload.version
    assert_equal 1, @model.metadata.dig("buildings", "count")
  end

  test "says so where the region has no survey for the place" do
    stub_request(:get, "#{SPW}/provinces/1/query").with(query: hash_including({})).to_return(body: { features: [] }.to_json, headers: { "Content-Type" => "application/json" })
    assert_raises(Maquette::Settings::Unavailable) { Maquette::Build.new(@model).call }
  end

  private
    def read_heights(bytes, faces)
      at = 0
      Array.new(faces) do
        points = bytes.getbyte(at + 3)
        at += 4
        Array.new(points) { |k| bytes.byteslice(at + (k * 10) + 4, 2).unpack1("v") * 0.05 }.tap { at += points * 10 }
      end.flatten
    end
end

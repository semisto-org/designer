require "test_helper"
require Rails.root.join("lib/tasks/relief_bench/land").to_s
require Rails.root.join("lib/tasks/relief_bench/world").to_s

# The bench's stand-ins for the elevation service, the cadastre and the
# address search (RELIEF_BENCH=1, development only).
class ReliefBenchWorldTest < ActiveSupport::TestCase
  World = ReliefBench::World

  setup do
    @dir = Dir.mktmpdir
    @file = World::FILE
    World.send(:remove_const, :FILE)
    World.const_set(:FILE, Pathname(@dir).join("world.json"))
    say({ "cadastre" => { "delay" => 0 }, "geocoder" => { "delay" => 0 }, "elevation" => { "delay" => 0 } })
  end

  teardown do
    World.send(:remove_const, :FILE)
    World.const_set(:FILE, @file)
    FileUtils.rm_rf(@dir)
  end

  def say(settings) = File.write(World::FILE, settings.to_json)

  test "never outside development" do
    assert_raises(RuntimeError) { World.install }
    assert_not Providers::Elevation.singleton_class.include?(World::Fakes::Elevation)
  end

  test "three parcels make the land, the lane has none" do
    cadastre = World::Cadastre.new
    at = ->(x, y) { cadastre.parcel_at(*ReliefBench::Land.lng_lat(x, y)) }
    parcels = [ at.call(-46, 41), at.call(30, 45), at.call(0, 0) ]
    assert_equal [ "BENCH 128 A", "BENCH 128 B", "BENCH 131" ], parcels.map(&:capakey)
    assert_nil at.call(0, ReliefBench::Land.new.lane(0))

    map = Map.create!(name: "Banc", owner: users(:michael), region: regions(:wallonia))
    Boundaries::ParcelUnion.new(map, parcels.map { |parcel| { capakey: parcel.capakey, lng: parcel.lng, lat: parcel.lat } }, cadastre:).call
    assert_in_delta 15_500, map.reload.area_m2, 1_000
  end

  test "a service fails when the bench says so, and comes back" do
    geocoder = World::Geocoder.new
    assert_equal "Rue du Banc 12", geocoder.search("rue du banc 12").first.label
    say({ "geocoder" => { "delay" => 0, "fail" => true } })
    assert_raises(Providers::Geocoder::Unavailable) { geocoder.search("rue du banc 12") }
  end
end

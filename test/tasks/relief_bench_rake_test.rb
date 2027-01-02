require "test_helper"

class ReliefBenchRakeTest < ActiveSupport::TestCase
  MAPS = %w[nowhere bare valley garden].freeze

  setup do
    Rails.application.load_tasks unless Rake::Task.task_defined?("relief:bench")
    # A narrow margin around the land: the relief is computed, cell by cell.
    Region.find_each { |region| region.update!(settings: region.settings.deep_merge("relief" => { "margin_m" => 4 })) }
  end

  def bench(dir)
    saved = ENV["OUT"]
    ENV["OUT"] = File.join(dir, "ids.json")
    Rake::Task["relief:bench"].reenable
    assert_output(/"garden":/) { Rake::Task["relief:bench"].invoke }
    JSON.parse(File.read(ENV["OUT"]))
  ensure
    saved ? ENV["OUT"] = saved : ENV.delete("OUT")
  end

  test "makes a map without a place, a bare one, a valley and a garden, and starts over without touching anyone else's maps" do
    others = Map.ids
    Dir.mktmpdir do |dir|
      ids = bench(dir)

      nowhere = Map.find(ids["nowhere"])
      assert_nil nowhere.center
      assert_nil nowhere.boundary

      bare = Map.find(ids["bare"])
      assert_nil bare.boundary
      assert_nil bare.terrain
      assert bare.center.present? && bare.address.present?

      valley = Map.find(ids["valley"])
      assert_in_delta 15_500, valley.area_m2, 1_000
      assert_equal %w[building existing_hedge existing_tree path_existing], valley.features.distinct.pluck(:kind).sort
      assert valley.terrain.ready?
      %w[grid surface landcover texture].each { |kind| assert valley.terrain.file(kind).byte_size.positive?, kind }
      stats = valley.terrain.metadata["stats"]
      assert_includes 8..13, stats["slope_mean_pct"]
      assert_operator stats["slope_p90_pct"], :<, 18
      assert_empty valley.terrain.metadata["warnings"]

      garden = Map.find(ids["garden"])
      first, second = garden.variants.ordered.to_a
      assert_equal ids["garden_variants"], [ first.id, second.id ]
      assert first.retained
      assert_equal 300, garden.features.in_design.where(kind: "plant").count
      assert_equal 45, second.features.where(kind: "plant").count
      assert_equal %w[canopy ground_cover herbaceous root shrub sub_canopy vine], ReliefBench::Design::LAYERS.keys.sort
      planted = garden.features.where(kind: "plant").filter_map { |plant| plant.properties["planted_on"] }
      assert_equal 3, planted.uniq.size
      assert planted.all? { |day| day < Date.current.iso8601 }
      %w[swale pond path fence gate bench table].each { |kind| assert garden.features.exists?(kind:), kind }
      assert_equal [ [ "designer@bench.test", "owner" ], [ "editor@bench.test", "editor" ] ], garden.memberships.map { |one| [ one.user.email_address, one.role ] }.sort

      # What the script serves in place of OpenStreetMap: the 3D view reads it as it would the real answer.
      roads = JSON.parse(File.read(File.join(dir, "roads.json")))["roads"]
      assert(roads.all? { |road| road["points"].size == road["nodes"].size })
      assert_equal 7, JSON.parse(File.read(File.join(dir, "buildings.json")))["buildings"].size

      again = bench(dir)
      assert_empty Map.where(id: ids.values_at(*MAPS))
      assert_equal others.sort, Map.where.not(id: again.values_at(*MAPS)).ids.sort
      assert_equal 2, User.where("email_address LIKE ?", "%@bench.test").count
    end
  end

  test "refuses to run in production" do
    Rake::Task["relief:bench"].reenable
    assert_no_difference [ "Map.count", "User.count" ] do
      assert_output(nil, /Development or test only/) do
        Rails.env = "production"
        assert_raises(SystemExit) { Rake::Task["relief:bench"].invoke }
      ensure
        Rails.env = "test"
      end
    end
  end
end

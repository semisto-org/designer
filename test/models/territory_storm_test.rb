require "test_helper"
require "test_helpers/territories_test_helper"
require "test_helpers/flood_test_helper"

class TerritoryStormTest < ActiveSupport::TestCase
  include ActiveJob::TestHelper

  setup do
    @territory = make_small_commune(make_team("Semisto", admin: users(:michael)))
    @territory.region.update!(settings: @territory.region.settings.merge("flood" => FloodTestHelper::FLOOD))
    @storm = @territory.storms.create!(storm: "2021-07")
  end

  test "a storm is kept once per territory" do
    assert_not @territory.storms.build(storm: "2021-07").valid?
    assert_not @territory.storms.build(storm: "2002-08", scenario: "unknown").valid?
  end

  test "asked again, the one before stays up meanwhile" do
    @storm.update!(status: "ready", built_at: 1.day.ago, metadata: { "most" => 12.5, "place" => { "cols" => 3 } })
    assert_enqueued_jobs(1, only: TerritoryStormJob) { 2.times { @storm.request!(users(:michael)) } }
    state = Flood::Status.new(@territory).of("2021-07")
    assert_equal [ "queued", 12.5 ], state.values_at(:status, :most)
    assert_includes state[:sheets], @storm.version
    assert_not Flood::Status.new(@territory).as_mcp.sole.key?(:sheets)
  end

  test "what the works change is told to the page and to the AI, the sheet that draws it to the page alone" do
    @storm.update!(status: "ready", built_at: 1.day.ago, metadata: { "most" => 12.5 })
    @territory.storms.create!(storm: "2021-07", scenario: "regenerated", status: "ready", built_at: Time.current, metadata: { "most" => 9.5, "change" => { "freed_ha" => 4.1 } })
    status = Flood::Status.new(@territory)
    page, ai = status.of("2021-07"), status.as_mcp.sole
    [ page, ai ].each { |told| assert_equal({ "freed_ha" => 4.1 }, told.dig(:regenerated, :change)) }
    assert_includes page.dig(:regenerated, :changes), "/sheets/change?"
    assert_not ai[:regenerated].key?(:changes)
    assert_equal FloodTestHelper::FLOOD["partners"].keys, ai[:partners].pluck(:key), "who to call for the first steps"
  end

  test "a landscape is no longer compared once the storm was worked out again, or the water runs otherwise" do
    built = { storm: "2021-07", status: "ready" }
    @storm.update!(**built, built_at: 1.day.ago, metadata: { "most" => 12.5, "version" => Flood::Build::VERSION })
    metadata = { "most" => 9.5, "version" => Flood::Build::VERSION, "against" => @storm.reload.built_at.to_i, "change" => { "freed_ha" => 4.1 } }
    regenerated = @territory.storms.create!(**built, scenario: "regenerated", built_at: Time.current, metadata:)
    told = -> { Flood::Status.new(@territory).of("2021-07") }
    assert_equal [ 3.0, nil ], told.call[:regenerated].values_at(:less_ha, :outdated)

    @storm.update!(built_at: Time.current)
    assert_empty told.call[:regenerated].slice(:change, :changes, :less_ha), "against a storm that is no longer there"
    assert_equal 9.5, told.call.dig(:regenerated, :most)

    regenerated.update!(metadata: metadata.merge("version" => 1, "against" => nil))
    assert_empty told.call[:regenerated].slice(:change, :less_ha)
    assert told.call.dig(:regenerated, :outdated)
    assert_nil told.call[:outdated]
  end

  test "a land that cannot be read ends the storm, a service that does not answer has it wait" do
    @storm.request!(users(:michael))
    assert_no_enqueued_jobs(only: TerritoryStormJob) { TerritoryStormJob.new.perform(@storm) }
    assert_equal [ "failed", "unavailable" ], [ @storm.status, @storm.error ], "no detailed model"

    @storm.update!(status: "pending")
    job = TerritoryStormJob.new
    job.define_singleton_method(:build) { |*| raise Providers::RiverGauges::Unavailable, "busy" }
    assert_enqueued_jobs(1, only: TerritoryStormJob) { job.perform(@storm) }
    assert_equal "waiting", @storm.shown_status
  end

  test "a storm that lost its worker starts again" do
    @storm.request!(users(:michael))
    travel 31.minutes
    assert_enqueued_jobs(1, only: TerritoryStormJob) { TerritoryStormJob.resume }
  end

  test "a region without gauges replays nothing" do
    @territory.region.update!(settings: @territory.region.settings.except("flood"))
    assert_empty Flood::Status.new(@territory.reload).as_json
  end
end

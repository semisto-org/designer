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

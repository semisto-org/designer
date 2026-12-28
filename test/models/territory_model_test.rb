require "test_helper"
require "test_helpers/territories_test_helper"
require "test_helpers/maquette_test_helper"

class TerritoryModelTest < ActiveSupport::TestCase
  include ActiveJob::TestHelper

  setup do
    @territory = make_small_commune(make_team("Semisto", admin: users(:michael)))
    @model = @territory.create_model!
  end

  test "asking starts one build at a time" do
    assert_enqueued_jobs(1, only: TerritoryModelJob) { 2.times { @model.request!(users(:michael)) } }
    assert_equal "queued", @model.state[:status]
    # Silent for too long: it can be asked again.
    travel 31.minutes
    assert_equal "interrupted", @model.reload.state[:status]
    assert_enqueued_jobs(1, only: TerritoryModelJob) { assert @model.request!(users(:michael)) }
  end

  test "a finished model can be asked again and stays readable meanwhile" do
    @model.update!(status: "ready", built_at: 1.day.ago, metadata: { "level" => 97, "buildings" => { "count" => 12, "measured" => 11 }, "trees" => { "count" => 40 } })
    @model.request!(users(:michael))
    status = Maquette::Status.new(@territory.reload).as_json
    assert_equal [ "queued", 12, 40, 97 ], status.values_at(:status, :buildings, :trees, :level)
    assert_includes status[:tiles], @model.version
  end

  test "resume picks up the builds that lost their worker, not those that wait for their next try" do
    @model.request!(users(:michael))
    assert_no_enqueued_jobs(only: TerritoryModelJob) { TerritoryModelJob.resume }
    travel 31.minutes
    assert_enqueued_jobs(1, only: TerritoryModelJob) { 2.times { TerritoryModelJob.resume } }
    @model.update!(queued_at: 2.hours.from_now)
    @model.update_columns(updated_at: 2.hours.ago)
    assert_no_enqueued_jobs(only: TerritoryModelJob) { TerritoryModelJob.resume }
    assert_equal "waiting", @model.reload.state[:status]
  end

  test "a failure is tried again later, three times, and a place without a survey is not" do
    @model.request!(users(:michael))
    build_raising(Providers::RasterArchive::Error) do
      3.times do |k|
        assert_enqueued_jobs(1, only: TerritoryModelJob) { TerritoryModelJob.new.perform(@model) }
        assert_equal [ "pending", k + 1 ], [ @model.status, @model.attempts ]
      end
      assert_no_enqueued_jobs(only: TerritoryModelJob) { TerritoryModelJob.new.perform(@model) }
      assert_equal "failed", @model.status
    end

    @model.update!(status: "pending", attempts: 0)
    build_raising(Maquette::Settings::Unavailable) { TerritoryModelJob.new.perform(@model) }
    assert_equal [ "failed", 0 ], [ @model.status, @model.attempts ]
  end

  test "regions without a survey have no detailed model" do
    @territory.region.update!(settings: @territory.region.settings.except("model"))
    @model.destroy!
    assert_nil Maquette::Status.new(@territory.reload).as_json
  end

  private
    # A build that ends on this error.
    def build_raising(error)
      Maquette::Build.define_singleton_method(:new) { |*| Object.new.tap { |build| build.define_singleton_method(:call) { raise error, "cut" } } }
      yield
    ensure
      Maquette::Build.singleton_class.remove_method(:new)
    end
end

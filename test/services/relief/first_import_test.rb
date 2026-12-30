require "test_helper"
require_relative "../../test_helpers/relief_test_helper"

class Relief::FirstImportTest < ActiveSupport::TestCase
  include ReliefTestHelper
  include ActiveJob::TestHelper

  setup do
    configure_relief_region(regions(:wallonia), "chunk" => 20_000)
    @map = Map.create!(name: "Une adresse", owner: users(:michael), region: regions(:wallonia),
                       center: RGeo::Geographic.spherical_factory(srid: 4326).point(4.9, 50.34))
    @first = @map.create_first_terrain!
  end

  def import
    Relief::FirstImport.new(@first, provider: instant_provider).call
    @first.reload
  end

  test "one request for the ground, one for the photo, and nothing else" do
    stub_spw(surface: false, landcover: false)
    import
    # No warm-up of the neighbourhood, no regrade: only the storage's own work on the photo.
    assert_empty enqueued_jobs.map { |job| job["job_class"] }.reject { |name| name.start_with?("ActiveStorage::") }

    assert_equal "ready", @first.status, @first.error
    assert_equal 4.0, @first.cell_size_m
    assert_equal @first.cols * @first.rows * 2, @first.grid.blob.byte_size
    assert_equal ReliefTestHelper::JPEG, @first.texture.download
    assert_equal "there", @first.metadata["photo"]
    assert_equal "MNT de test", @first.metadata.dig("sources", "terrain")
    assert_not @first.surface.attached?
    assert_not @first.landcover.attached?
    assert_requested :post, "#{ReliefTestHelper::MNT}/identify", times: 1
    assert_nil @map.reload.terrain
  end

  test "the photo refused: the ground stands without it, and says so" do
    stub_spw(surface: false, landcover: false, texture: false)
    stub_request(:get, %r{#{Regexp.escape(ReliefTestHelper::ORTHO)}/export}).to_return(status: 404)
    import
    assert_equal "ready", @first.status
    assert_equal "none", @first.metadata["photo"]
  end

  test "the ground refused: a failure in the person's words, that can be started again" do
    stub_spw(surface: false, landcover: false)
    stub_request(:post, "#{ReliefTestHelper::MNT}/identify").to_return(status: 500)
    import
    assert_equal "failed", @first.status
    assert_equal I18n.t("relief_start.errors.provider"), @first.error
    assert_equal "there", @first.metadata["photo"], "the place stays on the page that says it"

    WebMock.reset_executed_requests!
    photo = stub_request(:get, %r{#{Regexp.escape(ReliefTestHelper::ORTHO)}/export}).to_return(status: 500)
    stub_identify(ReliefTestHelper::MNT, ->(_x, _y) { 200.0 })
    import
    assert_equal "ready", @first.status, @first.error
    assert_nil @first.error
    assert_not_requested photo
    assert_equal ReliefTestHelper::JPEG, @first.texture.download
  end

  test "asked again somewhere else, the photo is taken again" do
    stub_spw(surface: false, landcover: false)
    import
    @map.update!(center: RGeo::Geographic.spherical_factory(srid: 4326).point(4.91, 50.34))
    stub_request(:get, %r{#{Regexp.escape(ReliefTestHelper::ORTHO)}/export}).to_return(status: 404)
    import
    assert_equal "none", @first.metadata["photo"]
    assert_not @first.texture.attached?
  end

  test "a place without heights says so" do
    stub_spw(surface: false, landcover: false)
    stub_identify(ReliefTestHelper::MNT, ->(_x, _y) { nil })
    import
    assert_equal "failed", @first.status
    assert_match(/100 %/, @first.error)
  end

  test "an address removed meanwhile" do
    @map.update_columns(center: nil)
    import
    assert_equal I18n.t("relief_start.errors.no_place"), @first.error
  end

  test "it withdraws when the fine relief came first" do
    stub_spw(surface: false, landcover: false)
    @map.create_terrain!(status: "ready")
    Relief::FirstImport.new(@first, provider: instant_provider).call
    assert_not MapTerrain.exists?(@first.id)
  end

  test "the fine relief replaces it: the first one goes, with its files" do
    configure_relief_region
    stub_spw
    @map.update!(boundary: square(lng: 4.9, lat: 50.34, size: 0.00025))
    @first.update!(status: "ready")
    fine = @map.create_terrain!
    Relief::TerrainImport.new(fine, provider: instant_provider).call
    assert_equal "ready", fine.reload.status, fine.error
    assert_not MapTerrain.exists?(@first.id)
  end

  test "a fine relief that fails leaves the first one: one keeps working on it" do
    configure_relief_region
    stub_request(:post, "#{ReliefTestHelper::MNT}/identify").to_return(status: 500)
    @map.update!(boundary: square(lng: 4.9, lat: 50.34, size: 0.00025))
    @first.update!(status: "ready")
    fine = @map.create_terrain!
    Relief::TerrainImport.new(fine, provider: instant_provider).call
    assert_equal "failed", fine.reload.status
    assert MapTerrain.exists?(@first.id)
  end
end

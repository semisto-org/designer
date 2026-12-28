require "test_helper"
require "test_helpers/territories_test_helper"
require "test_helpers/maquette_test_helper"

class Territories::ModelsControllerTest < ActionDispatch::IntegrationTest
  include MaquetteTestHelper

  setup do
    @team = make_team("Semisto", admin: users(:michael), members: [ users(:bob) ])
    @team.grant_territory_module!
    @territory = make_small_commune(@team)
  end

  test "an editor starts the build, once" do
    sign_in_as users(:bob)
    assert_enqueued_jobs(1, only: TerritoryModelJob) { 2.times { post territory_model_path(@territory), as: :json } }
    assert_response :accepted
    assert_equal "queued", response.parsed_body["status"]
    get territory_model_path(@territory), as: :json
    assert_equal "queued", response.parsed_body["status"]
    assert_equal users(:bob), @territory.model.requested_by
  end

  test "no survey in the region, an archived territory or another team: no build" do
    sign_in_as users(:bob)
    @territory.region.update!(settings: @territory.region.settings.except("model"))
    post territory_model_path(@territory), as: :json
    assert_response :unprocessable_entity
    model_region
    @territory.archive!
    post territory_model_path(@territory), as: :json
    assert_response :forbidden
    sign_in_as users(:alice)
    post territory_model_path(@territory), as: :json
    assert_response :not_found
    assert_equal 0, TerritoryModel.count
  end

  test "serves the tiles of the model to the team, kept for good by the browser" do
    packed = ActiveSupport::Gzip.compress("trees!")
    model = @territory.create_model!(status: "ready", built_at: Time.current, tile_index: { "ground/15/1/2" => [ 0, 3 ], "trees/14/3/4" => [ 3, packed.bytesize ] })
    model.pack.attach(io: StringIO.new("PNG#{packed}".b), filename: "model.pack")
    sign_in_as users(:bob)

    get "/territories/#{@territory.id}/model/ground/15/1/2?v=#{model.version}"
    assert_equal [ "PNG", "image/png" ], [ response.body, response.media_type ]
    assert_includes response.headers["Cache-Control"], "immutable"

    get "/territories/#{@territory.id}/model/trees/14/3/4?v=#{model.version}"
    assert_equal "gzip", response.headers["Content-Encoding"]
    assert_equal "trees!", ActiveSupport::Gzip.decompress(response.body)

    # An older address still answers, but is not kept.
    get "/territories/#{@territory.id}/model/ground/15/1/2?v=old"
    assert_includes response.headers["Cache-Control"], "no-store"
    get "/territories/#{@territory.id}/model/trees/14/9/9?v=#{model.version}"
    assert_response :no_content

    sign_in_as users(:alice)
    get "/territories/#{@territory.id}/model/ground/15/1/2?v=#{model.version}"
    assert_response :not_found
  end
end

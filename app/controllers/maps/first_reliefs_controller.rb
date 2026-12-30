# The first relief of a map without an outline, for its 3D view: where it
# stands (GET), fetch it (POST), its files and the buildings on it. See
# Relief::FirstRelief for what it is and why nothing else reads it.
#
# Part of the new way of drawing in 3D (relief/stroke): for the admins who
# may try it, on maps they edit. For anyone else it does not exist.
module Maps
  class FirstReliefsController < ApplicationController
    include MapScoped
    include TriesStrokeHand

    before_action :require_stroke_hand!
    before_action :set_map
    before_action :require_editor!
    # What one asks for counts; asking again for what the service did not give does not, or hardly.
    too_often = -> { render json: { message: t("relief_start.errors.too_often") }, status: :too_many_requests }
    rate_limit to: 12, within: 1.hour, by: -> { Current.user&.id }, only: :create, unless: :came_to_nothing?, with: too_often
    rate_limit to: 60, within: 1.hour, by: -> { Current.user&.id }, only: :create, if: :came_to_nothing?, name: "again", with: too_often

    def show
      render json: state
    end

    # One at a time: asked again while it comes, the answer is where it
    # stands. `wide`: a kilometre instead of four hundred metres.
    def create
      return refuse(:no_place) unless @map.center
      return refuse(:has_relief, :conflict) if @map.terrain&.ready?
      return refuse(:unavailable, scope: "relief.errors") unless Providers::Elevation.available?(@map.region)

      # The one of an address since put right goes, even on its way (FirstImport sees it).
      @map.first_terrain&.destroy unless Relief::FirstRelief.new(@map).terrain
      terrain = @map.reload_first_terrain || @map.build_first_terrain
      return render(json: state, status: :accepted) if terrain.persisted? && terrain.in_progress?
      return render(json: state) if Relief::FirstRelief.new(@map).covers?(wide: params[:wide].present?)

      wide = params[:wide].present?
      # Started again after a failure: the photo that did come stays on the page (Relief::FirstImport checks its place).
      photo = terrain.failed? && terrain.metadata["wide"] == wide ? terrain.metadata.slice("photo", "texture") : {}
      terrain.update!(status: "pending", progress: 0, error: nil, metadata: photo.merge("wide" => wide))
      FirstReliefJob.perform_later(terrain)
      render json: state, status: :accepted
    rescue ActiveRecord::RecordNotUnique
      # Asked twice at once: the other one is on its way.
      @map.reload_first_terrain
      render json: state, status: :accepted
    end

    def file
      attachment = @map.first_terrain&.file(params[:kind])
      return head :not_found unless attachment

      response.set_header("Cache-Control", ReliefsController::CACHE_CONTROL)
      send_data attachment.download, type: ReliefsController::CONTENT_TYPES.fetch(params[:kind]), disposition: "inline",
                                     filename: attachment.filename.to_s
    end

    # Volumes one recognises the place by; their heights are guessed until the surface model comes.
    def buildings
      answer = Relief::BuildingsAround.new(@map, terrain: @map.first_terrain).call
      return head :not_found unless answer

      response.set_header("Cache-Control", "private, max-age=86400") if answer[:available]
      render json: answer
    end

    private
      def came_to_nothing? = @map.first_terrain&.failed? || false

      def state
        Relief::FirstRelief.new(@map).as_json(file_url: ->(kind, terrain) { file_map_first_relief_path(@map, kind, v: terrain.version) })
      end

      def refuse(key, status = :unprocessable_entity, scope: "relief_start.errors")
        render json: { message: t(key, scope:) }, status:
      end
  end
end

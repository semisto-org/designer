# The 3D relief of a map, with rain, runoff and sun (full-screen page), and
# its rasters, read by the browser as typed arrays. All analyses run in the
# browser; nothing but the page and the files comes from here.
module Maps
  class ReliefsController < ApplicationController
    include MapScoped

    # The files change only with a new import, and their URL carries its
    # version (`?v=`): a year of private cache is safe.
    CACHE_CONTROL = "private, max-age=31536000, immutable".freeze
    CONTENT_TYPES = { "grid" => "application/octet-stream", "surface" => "application/octet-stream",
                      "landcover" => "application/octet-stream", "texture" => "image/jpeg" }.freeze

    before_action :set_map

    def show
      terrain = @map.terrain
      # Every variant comes along: the viewer goes from one to another in 3D, as on the map.
      variants = @map.variants.includes(:created_by).to_a
      render inertia: "maps/reliefs/show", props: {
        map: @map.as_inertia(Current.user),
        terrain: terrain&.ready? ? terrain.as_grid(url_for: ->(kind) { file_map_relief_path(@map, kind, v: terrain.version) }) : nil,
        overview: Relief::Overview.new(@map).as_json,
        features: @map.features.where.not(status: "rejected").map(&:as_geojson),
        variants: variants.map(&:as_json),
        growingPlants: Relief::GrowingPlants.across(@map, variants.sort_by { _1.retained ? 0 : 1 }, drafts: @map.editable_by?(Current.user)),
        timezone: @map.region.setting(:relief, :timezone) || Time.zone.tzinfo.name,
        hardinessZone: @map.hardiness_zone,
        location: location,
        landcoverClasses: @map.region.setting(:relief, :landcover_classes) || {},
        soilModel: soil_model,
        buildingsUrl: terrain&.ready? && Relief::BuildingsAround.available?(@map) ? buildings_map_relief_path(@map, v: terrain.version) : nil,
        roadsUrl: terrain&.ready? && Relief::RoadsAround.available? ? roads_map_relief_path(@map, v: terrain.version) : nil,
        # The plan that covers the map, for the elements' sheets opened over the 3D.
        mapEntitlements: Entitlements.for_map(@map).as_json,
        canEdit: @map.editable_by?(Current.user),
        **who_props,
        # The new way of drawing in 3D (relief/stroke), tried by admins who ask for it (`?hand=stroke`).
        strokeHand: Current.user&.admin? || false,
        aerialViews: @map.aerial_views.ready.newest_first.map { _1.as_inertia(archive_url: archive_map_aerial_view_path(@map, _1)) },
        **start_props
      }
    end

    def file
      attachment = @map.terrain&.ready? && @map.terrain.file(params[:kind])
      return head :not_found unless attachment

      response.set_header("Cache-Control", CACHE_CONTROL)
      send_data attachment.download, type: CONTENT_TYPES.fetch(params[:kind]), disposition: "inline",
                                     filename: attachment.filename.to_s
    end

    # The buildings over the terrain's extent, for volumes in 3D: the
    # OpenStreetMap footprints, and the region's real 3D buildings where it
    # publishes them (Relief::BuildingsAround). A provider that fails
    # answers an empty list: the relief stays usable without them.
    def buildings
      answer = Relief::BuildingsAround.new(@map).call
      return head :not_found unless answer

      response.set_header("Cache-Control", "private, max-age=86400") if answer[:available]
      render json: answer
    end

    # The roads over the terrain's extent, drawn on the relief with a few
    # simulated cars (Relief::RoadsAround).
    def roads
      answer = Relief::RoadsAround.new(@map).call
      return head :not_found unless answer

      response.set_header("Cache-Control", "private, max-age=86400") if answer[:available]
      render json: answer
    end

    # The contour line through a point (« Suivre la courbe » in the drawing
    # toolbar): GeoJSON, altitude and length, or why none can be traced.
    def contour
      lng = Float(params[:lng], exception: false)
      lat = Float(params[:lat], exception: false)
      return head :bad_request unless lng && lat

      render json: Relief::Contour.new(@map, lng:, lat:).call.as_json
    rescue Relief::Contour::Error => e
      render json: { message: e.message, reason: e.key }, status: :unprocessable_entity
    end

    # Where a pond will overflow: the lowest point of its outline, or its
    # spillway (Relief::OverflowPoint). 204 without a relief.
    def overflow
      point = Relief::OverflowPoint.new(@map, @map.features.where.not(status: "rejected").find(params[:feature_id])).call
      point ? render(json: point) : head(:no_content)
    end

    # The catchment of a pond, swale or rain garden (`feature_id`) or of a
    # point (`lng`, `lat`): outline, area, capacity, rain that fills it.
    def catchment
      catchment =
        if params[:feature_id].present?
          Relief::Catchment.new(@map, feature: @map.features.find(params[:feature_id]))
        else
          lng = Float(params[:lng], exception: false)
          lat = Float(params[:lat], exception: false)
          return head :bad_request unless lng && lat

          Relief::Catchment.new(@map, lng:, lat:)
        end
      render json: catchment.call.as_json
    rescue Relief::Catchment::Error => e
      render json: { message: e.message, reason: e.key }, status: :unprocessable_entity
    end

    # The keypoints of the terrain's valleys, each with its keyline.
    def keypoints
      render json: Relief::Keypoints.new(@map).call.as_json
    rescue Relief::Keypoints::Error => e
      render json: { message: e.message, reason: e.key }, status: :unprocessable_entity
    end

    # Lines parallel to a keyline (`feature_id`), every `spacing_m` metres,
    # `above` and `below` it.
    def parallels
      feature = @map.features.where.not(status: "rejected").find(params[:feature_id])
      lines = Relief::Parallels.new(@map, feature:, spacing_m: params[:spacing_m], above: params[:above], below: params[:below]).call
      render json: { lines: lines.map(&:as_json) }
    rescue Relief::Parallels::Error => e
      render json: { message: e.message, reason: e.key }, status: :unprocessable_entity
    end

    # What the relief says about an observation made during a downpour
    # (`feature_id`), and the rain the nearest station measured that day.
    def storm
      feature = @map.features.where.not(status: "rejected").find(params[:feature_id])
      relief =
        begin
          Relief::StormCheck.new(@map, feature:).call.as_json.merge(available: true)
        rescue Relief::StormCheck::Error => e
          { available: false, reason: e.key, message: e.message }
        end
      return render(json: relief.slice(:message, :reason), status: :unprocessable_entity) if relief[:reason] == :not_storm

      date = feature.observed_at&.in_time_zone&.to_date
      rain = date ? WeatherStations::MapReport.new(@map).rain_on(date) : { "available" => false, "reason" => "no_data" }
      render json: { relief:, rain: }
    end

    private
      # From the address to the land in relief without leaving the 3D view
      # (relief/start): given to those who may draw there with the new hand,
      # and to no one else, not even an empty key.
      def start_props
        return {} unless Current.user&.admin? && @map.editable_by?(Current.user)

        first = @map.first_terrain
        parcels = Providers::Cadastre.for(@map.region)
        { start: {
          parcels: parcels.present?, seal: Boundaries::Outline.new(@map).seal, sourceM: Relief::FirstRelief.source_m(@map),
          first: (first_relief_state unless @map.terrain&.ready?),
          buildingsUrl: (buildings_map_first_relief_path(@map, v: first.version) if first&.ready? && Relief::BuildingsAround.available?(@map))
        } }
      end

      def first_relief_state
        Relief::FirstRelief.new(@map).as_json(file_url: ->(kind, terrain) { file_map_first_relief_path(@map, kind, v: terrain.version) })
      end

      def soil_model
        settings = @map.effective_water_settings
        { soil: settings["soil"], uniformRate: settings["uniform_rate_mm_h"].to_f, storage: settings["storage_mm"].to_f,
          rateFactor: settings["rate_factor"].to_f, storageFactor: settings["storage_factor"].to_f,
          percolation: settings["percolation_mm_h"].to_f, measurements: @map.infiltration_measurements }
      end

      # For those who draw: the first names of the people on the map, to say
      # who changed what one is on, and who asked an AI for each draft.
      def who_props
        return {} unless @map.editable_by?(Current.user)
        {
          people: @map.participants.or(User.where(id: @map.owner_id)).to_h { |user| [ user.id, user.display_name.split.first ] },
          draftedBy: @map.features.where(status: "draft").where.not(created_by_id: nil).pluck(:id, :created_by_id).to_h
        }
      end

      # Where the sun is computed: the boundary's centroid, else the map's
      # centre, else the region's.
      def location
        point = @map.boundary&.centroid || @map.center || @map.region.center
        point && [ point.x, point.y ]
      end
  end
end

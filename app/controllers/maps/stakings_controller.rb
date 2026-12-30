# The stakes of a work (FieldDay::Staking): numbered on the land in 3D, and
# the notebook page one prints or keeps before going out (the same address
# in a browser). `features` one line, outline or point, or the plants of a
# row (ids, comma separated); `a` and `b` the two fixed points, `spacing` in
# metres, `part` the page of a long line. Everyone on the map reads it;
# « Je l'emporte » (create) writes tasks and remembers the stakes on the
# element: editors only. A pipe or a cable in the way is named in the JSON of
# those who may see the networks; the page to print only says that there is one.
module Maps
  class StakingsController < ApplicationController
    include MapScoped

    before_action :set_map
    before_action :require_editor!, only: :create

    def show
      respond_to do |format|
        format.html do
          in_3d = Current.user&.admin?
          render inertia: "maps/stakings/show", props: { map: { id: @map.id, name: @map.name }, page: page_json, stakesIn3d: in_3d, mapUrl: map_relief_path(@map, **(in_3d ? stakes_in_3d : {})) }
        end
        format.json { render json: page_json.merge(networks_json) }
      end
    rescue FieldDay::Error => error
      respond_to do |format|
        format.html { redirect_to map_path(@map), alert: error.message }
        format.json { render_error error }
      end
    end

    def create
      result = FieldDay::Take.new(staking, by: Current.user, on: day, doubts: params[:doubts]).run!
      @staking = nil # read again: the element remembers its stakes now
      render json: { tasks: result.tasks.map { FieldDay::Board.task_json(_1) }, feature: result.feature&.as_geojson, **page_json, **networks_json }, status: :created
    rescue FieldDay::Error => error
      render_error error
    rescue ActiveRecord::RecordInvalid => error
      render_errors error.record
    end

    private
      def staking
        @staking ||= FieldDay::Staking.for(@map, ids: params[:features], fixed: [ params[:a], params[:b] ], spacing: params[:spacing], part: params[:part])
      end

      def page_json
        { staking: staking.as_json, knownNetwork: staking.networks.known?, doubts: FieldDay::Doubts.new(staking).as_json, sketch: FieldDay::Sketch.new(@map, staking).as_json, day: day.iso8601 }
      end

      def networks_json = FieldDay::Networks.shown_to?(@role) ? { networks: staking.networks.as_json } : {}

      # The stakes stand in the 3D view of the stroke hand only, which an admin alone can ask for today.
      def stakes_in_3d = { hand: "stroke", stakes: params[:features].presence, part: params[:part].presence }.compact

      def day
        Date.iso8601(params[:on].to_s)
      rescue Date::Error
        FieldDay.saturday
      end

      def render_error(error) = render(json: { message: error.message }, status: :unprocessable_content)
  end
end

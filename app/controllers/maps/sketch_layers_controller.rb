# Named layers of freehand ink (« Calques de croquis »): JSON API of the
# sketch tool. Everyone on the map reads them; editors create, rename,
# reorder, fade and remove them (removing one erases its ink).
module Maps
  class SketchLayersController < ApplicationController
    include MapScoped

    before_action :set_map
    before_action :require_editor!, except: :index
    before_action :set_sketch_layer, only: %i[update destroy]

    def index
      render json: { sketchLayers: list }
    end

    def create
      layer = @map.sketch_layers.new(sketch_layer_params.merge(created_by: Current.user))
      if layer.save
        render json: { sketchLayer: layer.as_inertia({}), sketchLayers: list }, status: :created
      else
        render_errors layer
      end
    end

    def update
      if @sketch_layer.update(sketch_layer_params)
        render json: { sketchLayer: @sketch_layer.as_inertia, sketchLayers: list }
      else
        render_errors @sketch_layer
      end
    end

    def destroy
      SketchLayer.transaction { @sketch_layer.destroy! }
      render json: { sketchLayers: list }
    end

    private
      def set_sketch_layer
        @sketch_layer = @map.sketch_layers.find(params[:id])
      end

      def list
        counts = SketchLayer.sketch_counts(@map)
        @map.sketch_layers.reload.map { |layer| layer.as_inertia(counts) }
      end

      def sketch_layer_params
        params.require(:sketch_layer).permit(:name, :position, :opacity)
      end
  end
end

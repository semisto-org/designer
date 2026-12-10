# The framed views of a map's « Jeu de plans » (Eric, 2026-12-09): everyone
# on the map reads them (and can print the set), editors add, adjust,
# reorder and remove them. Each answer gives the map's views in order.
#
#   GET    /maps/:map_id/print_views
#   POST   /maps/:map_id/print_views      { print_view: { title, scale, paper, orientation, center: [lon, lat], zone_id } }
#   PATCH  /maps/:map_id/print_views/:id  the same fields, and `position` to move it
#   DELETE /maps/:map_id/print_views/:id
module Maps
  class PrintViewsController < ApplicationController
    include MapScoped

    before_action :set_map
    before_action :require_editor!, except: :index
    before_action :set_view, only: %i[update destroy]

    def index
      render json: payload
    end

    def create
      view = @map.print_views.new(attributes.merge(created_by: Current.user))
      if view.save
        render json: payload.merge(id: view.id), status: :created
      else
        render json: { message: view.errors.full_messages.to_sentence }, status: :unprocessable_entity
      end
    end

    def update
      position = params.dig(:print_view, :position)
      if @view.update(attributes)
        move(position.to_i) unless position.nil?
        render json: payload
      else
        render json: { message: @view.errors.full_messages.to_sentence }, status: :unprocessable_entity
      end
    end

    def destroy
      @view.destroy!
      render json: payload
    end

    private

    def set_view
      @view = @map.print_views.find(params[:id])
    end

    def attributes
      raw = params.fetch(:print_view, {}).permit(:title, :scale, :paper, :orientation, :zone_id, center: [])
      out = raw.slice(:title, :scale, :paper, :orientation).to_h
      out[:title] = out[:title].to_s.strip.first(120) if out.key?(:title)
      if raw.key?(:zone_id)
        out[:zone_feature_id] = raw[:zone_id].presence && @map.features.find_by(id: raw[:zone_id])&.id
      end
      center = raw[:center]
      if center.is_a?(Array) && center.size == 2
        out[:longitude], out[:latitude] = center.map { Float(_1, exception: false) }
      end
      out
    end

    # Puts the view at `index` (0 first) and numbers the others after it.
    def move(index)
      views = @map.print_views.to_a.reject { _1.id == @view.id }
      views.insert(index.clamp(0, views.size), @view)
      MapPrintView.transaction do
        views.each_with_index { |view, i| view.update_column(:position, i) unless view.position == i }
      end
    end

    # The views, and whose document charter signs the set (name, logo, colours, footer).
    def payload
      theme = DocumentTheme.for_map(@map).as_json
      {
        views: @map.print_views.includes(:zone).map(&:as_json),
        signature: theme.slice(:name, :logoUrl, :headingColor, :accentColor, :textColor, :footer)
      }
    end
  end
end

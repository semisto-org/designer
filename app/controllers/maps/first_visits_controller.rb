# The one thing to go and see that closes the first hour on a land in 3D
# (FieldDay::FirstVisit): what is noted already (GET), noted for Saturday
# (POST), once per map whatever the tab, the reload or the language.
#
# Part of the new way of drawing in 3D (relief/start): for the admins who may
# try it, on maps they edit.
module Maps
  class FirstVisitsController < ApplicationController
    include MapScoped
    include TriesStrokeHand

    before_action :require_stroke_hand!
    before_action :set_map
    before_action :require_editor!

    def show
      render json: { visit: FieldDay::FirstVisit.noted(@map).as_json }
    end

    # { visit: { lng, lat, name, title, notes, due_on } }; `feature` is the note when it has just been made.
    def create
      sent = params.require(:visit)
      lng, lat = Float(sent[:lng], exception: false), Float(sent[:lat], exception: false)
      return render(json: { message: t("map_data.identify.invalid") }, status: :unprocessable_content) unless lng && lat

      noted = FieldDay::FirstVisit.note!(@map, by: Current.user, lng:, lat:, name: sent[:name].to_s, title: sent[:title].to_s, notes: sent[:notes].to_s, on: day(sent[:due_on]))
      render json: { visit: noted.as_json, feature: (noted.note.as_geojson if noted.created) }, status: noted.created ? :created : :ok
    rescue ActiveRecord::RecordInvalid => error
      render_errors error.record
    end

    private
      def day(sent)
        Date.iso8601(sent.to_s)
      rescue Date::Error
        nil
      end
  end
end

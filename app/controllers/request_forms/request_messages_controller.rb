# The team's discussion of a request, on its page (RequestForms::RequestsController):
# anyone who reads the form's requests writes, and takes back their own
# messages. Once the request has a map, the discussion goes on there.
module RequestForms
  class RequestMessagesController < ApplicationController
    before_action :set_request

    def create
      if @request.map_id
        return render json: { message: t("request_forms.requests.discussion.moved") }, status: :unprocessable_entity
      end

      message = @request.messages.new(author: Current.user, body: params.require(:message).permit(:body)[:body])
      if message.save
        render json: { message: message.as_json_for(Current.user) }, status: :created
      else
        render_errors message
      end
    end

    def destroy
      message = @request.messages.find_by!(id: params[:id], author: Current.user)
      message.destroy!
      head :no_content
    end

    private
      def set_request
        form = RequestForm.find(params[:request_form_id])
        raise ActiveRecord::RecordNotFound unless form.reader?(Current.user)
        @request = form.project_requests.find(params[:request_id])
      end
  end
end

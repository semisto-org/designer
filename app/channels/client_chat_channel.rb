# A project's client channel (ClientChannel), live, for the team's side only:
# tells the tabs that show it which message moved, never its content. The
# client's page has no account to connect with: it asks again on its own.
class ClientChatChannel < ApplicationCable::Channel
  def subscribed
    map = Map.find_by(id: params[:map_id])
    if map && ClientChannel.shown_to?(current_user, map)
      stream_for ClientChannel.for(map)
    else
      reject
    end
  end
end

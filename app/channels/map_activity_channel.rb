# What changes around a map besides its features: photos and videos,
# documents, the plant palette, the project's variants. Each message only says which shelf moved
# (`{ scope: "photos" | "documents" | "palette", type: "map_photo"…, action:, id:, actorId: }`,
# sent by MapActivity); the open pages then read that shelf again through
# their usual endpoints, with their own rights, so nothing private travels
# on the stream.
class MapActivityChannel < ApplicationCable::Channel
  def subscribed
    map = Map.active.find_by(id: params[:map_id])
    if map&.viewable_by?(current_user)
      stream_for map
    else
      reject
    end
  end
end

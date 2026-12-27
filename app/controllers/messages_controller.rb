# « Messages » (/messages): every discussion the person takes part in, with
# the team's channels. One Inertia page for the list and the open
# conversation, whose messages come from the comments API (a map's) or from
# TeamChannels::MessagesController (a channel's).
class MessagesController < ApplicationController
  def index = render_page

  # The list again: unread counts and last messages, when something moved.
  def rooms
    render json: Collab::Rooms.new(Current.user, here: params[:everywhere].blank?, with: params[:with].presence&.to_i)
  end

  def channel
    channel = TeamChannel.readable_by(Current.user).find_by(id: params[:id])
    return redirect_to(messages_path, alert: t("messages.errors.gone")) unless channel
    render_page("channel:#{channel.id}")
  end

  def map
    map = Map.active.find_by(id: params[:id])
    return redirect_to(messages_path, alert: t("messages.errors.gone")) unless map&.chat_shown_to?(Current.user)
    # Followed in My Semisto: what is left of it here is beside the map.
    return redirect_to(beside_map(map)) if Collab::Rooms.new(Current.user).in_hub?(map) && ClientMessage.visible.joins(:client_channel).where(client_channels: { map_id: map.id }).none?
    render_page("map:#{map.id}")
  end

  # « Avec le client »: the same project's conversation with its client.
  def client
    map = Map.active.find_by(id: params[:id])
    return redirect_to(messages_path, alert: t("messages.errors.gone")) unless map && ClientChannel.shown_to?(Current.user, map)
    render_page("client:#{map.id}")
  end

  # What stands beside a project's conversation: its place, its next step and
  # what its messages asked to go and see (« À voir sur place »).
  def map_context
    map = Map.active.find_by(id: params[:id])
    return head :not_found unless map&.chat_shown_to?(Current.user)
    checks = map.tasks.pending.where(task_list_id: map.task_lists.where(key: TaskList::FIELD_KEY).select(:id)).ordered.includes(:assignee, :features)
    steps = map.tasks.pending.where.not(id: checks.map(&:id)).where.not(due_on: nil).order(:due_on, :id).limit(3).includes(:assignee, :features)
    render json: {
      map: { id: map.id, name: map.name, address: map.address, areaM2: map.area_m2, canEdit: map.editable_by?(Current.user) && !map.read_only_by_plan? && !map.archived? },
      fieldChecks: checks.map { |task| task.as_json.merge(commentId: task.comment_id) },
      nextTasks: steps.map(&:as_json),
      # What « # » cites, as the map's editor offers it.
      citables: map.features.where.not(status: "rejected").order(:id).map { |f| { id: f.id, layer: f.layer, label: Collab::CommentSerializer.feature_label(f) } }
    }
  end

  private
    def beside_map(map) = map_path(map, discussion: map.comment_key, anchor: ("comment-#{params[:message].to_i}" if params[:message].present?))

    def render_page(selected = nil)
      rooms = Collab::Rooms.new(Current.user, here: true, with: selected.to_s[/\Aclient:(\d+)\z/, 1]&.to_i)
      available = rooms.available?
      # A link to one conversation works for whoever takes part in it, even
      # without « Messages »: the page then shows that map's own dock.
      return redirect_to(map_path(selected.delete_prefix("map:"), discussion: "Map:#{selected.delete_prefix("map:")}")) if !available && selected&.start_with?("map:")
      render inertia: "messages/index", props: { available:, rooms: (rooms.as_json if available), selected:, focus: params[:message].presence&.to_i }
    end
end

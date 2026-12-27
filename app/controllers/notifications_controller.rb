# The bell in the header: unread discussion messages across all my maps
# (Collab::ChatInbox), my feedback that just went « En ligne »
# (Feedback.shipped_unseen), and « Tout marquer comme lu ».
class NotificationsController < ApplicationController
  def index
    render json: payload(Collab::ChatInbox.new(Current.user, here: true))
  end

  def read_all
    inbox = Collab::ChatInbox.new(Current.user, here: true)
    inbox.mark_all_read!
    Current.user.feedbacks.shipped_unseen.update_all(shipped_seen_at: Time.current)
    render json: payload(inbox)
  end

  private
    # A shipped feedback counts on the bell even when the discussions keep
    # it quiet: it is the person's own request, and it comes rarely.
    def payload(inbox)
      shipped = Current.user.feedbacks.shipped_unseen.includes(:map).limit(10).map(&:as_bell_json)
      json = inbox.as_json
      json.merge(shipped:, total: json[:total] + shipped.size)
    end
end

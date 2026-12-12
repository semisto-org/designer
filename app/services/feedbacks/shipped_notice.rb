module Feedbacks
  # « Ton retour est en ligne » to the author of a feedback that just
  # shipped (Feedback#ship!): a line on the bell (live, through
  # NotificationsChannel), a short e-mail (FeedbackMailer.shipped) and the
  # phone (ShippedPush, when the person lets it ring). Each one carries the
  # sentence that says what changed and the link that takes them where to
  # try it, on their map when there is one, so they can go and see it on
  # the ground.
  class ShippedNotice
    def initialize(feedback)
      @feedback = feedback
    end

    def deliver
      FeedbackMailer.shipped(@feedback).deliver_later
      FeedbackShippedPushJob.perform_later(@feedback.id)
      NotificationsChannel.broadcast_to(@feedback.user, { type: "feedback", feedbackId: @feedback.id, mapId: @feedback.map_id })
    end
  end
end

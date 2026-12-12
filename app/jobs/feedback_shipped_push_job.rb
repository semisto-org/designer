# The phone's « Ton retour est en ligne » (Feedbacks::ShippedPush), outside
# the request or the deploy watch that shipped it.
class FeedbackShippedPushJob < ApplicationJob
  queue_as :default

  def perform(feedback_id)
    feedback = Feedback.find_by(id: feedback_id) or return
    Feedbacks::ShippedPush.new(feedback).deliver
  end
end

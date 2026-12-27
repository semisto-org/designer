# A message of a live discussion that can be answered in a thread: a map's
# own discussion (Comment), a team's channel (TeamMessage) or a client's
# (ClientMessage).
#
# A thread has one level: answering an answer joins the same thread. Answers
# are messages of the discussion like any other (read, notified, e-mailed and
# listed with it); `parent_id` only says where they are shown.
#
# Including models say which discussion they belong to (`room`).
module Threaded
  extend ActiveSupport::Concern

  included do
    belongs_to :parent, class_name: name, optional: true
    has_many :replies, class_name: name, foreign_key: :parent_id, inverse_of: :parent

    before_validation :join_first_message, on: :create
    validate :parent_in_room, if: -> { parent_id.present? && (new_record? || parent_id_changed?) }

    scope :visible, -> { where(deleted_at: nil) }
    # What a discussion shows: its messages, and the place of a deleted one
    # that still holds answers (« Message supprimé »).
    scope :shown, -> {
      answers = arel_table.alias("answers")
      answered = Arel::SelectManager.new(answers).project(Arel.sql("1")).where(answers[:parent_id].eq(arel_table[:id]).and(answers[:deleted_at].eq(nil)))
      visible.or(where(answered.exists))
    }
  end

  def deleted? = deleted_at.present?

  # What the open tabs are told: a deleted message that was answered stays in
  # place, without its words.
  def live_change
    { type: destroyed? || (deleted? && replies.visible.none?) ? "delete" : "upsert", id: }
  end

  private
    def join_first_message
      self.parent = parent.parent if parent&.parent_id
    end

    def parent_in_room
      errors.add(:parent, :invalid) unless parent && parent.room == room
    end
end

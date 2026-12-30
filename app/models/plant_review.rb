# One sheet of the catalogue in the hands of a reviewer: who holds it, what
# they decided so far (Catalog::ReviewDecisions), the question they asked a
# colleague, how it ended. Reviewers take sheets by lots
# (Catalog::ReviewLot): two people never read the same one at the same time.
#
# - held:     `user` reviews it;
# - asking:   a question waits for a colleague, nobody holds it; the answer
#             brings it back to the one who asked;
# - released: given back or left aside, `user` is empty and the decisions
#             stay for the next person;
# - finished: `outcome` says how. A merged species is gone, its name stays.
class PlantReview < ApplicationRecord
  OUTCOMES = %w[published merged rejected].freeze
  # A lot nobody touched for that long goes back to the others.
  HOLD_FOR = 7.days

  belongs_to :species, class_name: "PlantSpecies", inverse_of: :reviews, optional: true
  belongs_to :user, optional: true
  belongs_to :asked_by, class_name: "User", optional: true
  belongs_to :answered_by, class_name: "User", optional: true

  validates :latin_name, presence: true
  validates :outcome, inclusion: { in: OUTCOMES }, allow_nil: true
  validates :question, :answer, length: { maximum: 2000 }

  before_validation { self.latin_name = species.latin_name if species && latin_name.blank? }

  # Still to review (a deploy may have put the species in the catalogue since).
  scope :unfinished, -> { where(finished_at: nil).joins(:species).merge(PlantSpecies.proposed) }
  scope :held, -> { unfinished.where.not(user_id: nil) }
  scope :asking, -> { unfinished.where.not(question: nil).where(answered_at: nil) }
  # Not free to take: someone holds it, or a question waits for its answer.
  scope :taken, -> { unfinished.where("plant_reviews.user_id IS NOT NULL OR (plant_reviews.question IS NOT NULL AND plant_reviews.answered_at IS NULL)") }

  def self.release_stale!
    active = where(finished_at: nil).where.not(user_id: nil).group(:user_id).having("MAX(touched_at) >= ?", HOLD_FOR.ago).select(:user_id)
    where(finished_at: nil).where.not(user_id: nil).where.not(user_id: active).update_all(user_id: nil, lot_at: nil, updated_at: Time.current)
  end

  def finished? = finished_at.present?
  def asking? = !finished? && question.present? && answered_at.nil?
  def held_by?(person) = !finished? && person.present? && user_id == person.id

  def ask!(question)
    update!(question:, asked_by: user, asked_at: Time.current, answer: nil, answered_by: nil, answered_at: nil, user: nil, touched_at: Time.current)
  end

  # Back to the one who asked, in the lot they have now.
  def answer!(answer, by:)
    update!(answer:, answered_by: by, answered_at: Time.current, user: asked_by, touched_at: Time.current,
            lot_at: PlantReview.where(user: asked_by).maximum(:lot_at) || lot_at)
  end

  def finish!(outcome, by:, before: nil, species: self.species)
    update!(outcome:, finished_at: Time.current, touched_at: Time.current, user: by, before:, species:)
  end
end

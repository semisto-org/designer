# A commit production ran, remembered once Feedbacks::ReleaseWatch has read
# what it brought: the commit deployed before it and the feedback it put
# « En ligne ».
class Deployment < ApplicationRecord
  validates :commit, presence: true, uniqueness: true

  scope :checked, -> { where.not(checked_at: nil) }
end

# An intern welcomed on one of the team's projects (« Accueillir sur ce
# projet »): they become an editor of that map only, never a member of the
# team, and the board shows them on the project with a « stagiaire » badge.
# previous_role: their role on the map before the welcome (nil: none);
# taking them off the project gives it back (Internships::Welcome.undo).
class InternshipPlacement < ApplicationRecord
  belongs_to :candidacy, class_name: "InternshipCandidacy", foreign_key: :internship_candidacy_id, inverse_of: :placements
  belongs_to :map
  belongs_to :placed_by, class_name: "User", optional: true

  validates :map_id, uniqueness: { scope: :internship_candidacy_id }
  validate :map_of_the_team

  private
    def map_of_the_team
      errors.add(:map, :invalid) if map && candidacy && map.organization_id != candidacy.organization_id
    end
end

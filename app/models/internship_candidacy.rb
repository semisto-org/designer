# Someone who would like to join a team as an intern (« Stagiaires »): their
# town (required: which places they can reach is the team's first question),
# when they can come on site, a few words about themselves and the
# opportunities they ticked. Every member of the team reads the pool on the
# team's « Stagiaires » page and moves each person along: interested,
# contacted, interning, alumni.
#
# A candidacy belongs to an account. One imported from Semisto's internal
# app (source "my_semisto") may wait for it, under its e-mail address only:
# it becomes the person's own when they sign in with that address (claim!).
# Withdrawing deletes it, with the placements' record (the maps they were
# welcomed on keep them as editors until someone removes them).
class InternshipCandidacy < ApplicationRecord
  STATUSES = %w[interested contacted interning alumni].freeze
  SOURCES = %w[web my_semisto].freeze
  CITY_MAX_LENGTH = 120
  TEXT_MAX_LENGTH = 2000

  belongs_to :organization
  belongs_to :user, optional: true
  has_many :placements, class_name: "InternshipPlacement", dependent: :destroy
  has_many :maps, through: :placements

  normalizes :email, with: ->(e) { e.to_s.strip.downcase }
  normalizes :city, :name, with: ->(v) { v.to_s.squish.presence }
  normalizes :availability, :presentation, :team_note, with: ->(v) { v.to_s.strip.presence }

  validates :email, presence: true, format: { with: URI::MailTo::EMAIL_REGEXP }, uniqueness: { scope: :organization_id }
  validates :city, presence: true, length: { maximum: CITY_MAX_LENGTH }
  validates :availability, :presentation, :team_note, length: { maximum: TEXT_MAX_LENGTH }
  validates :status, inclusion: { in: STATUSES }
  validates :source, inclusion: { in: SOURCES }
  validates :latitude, numericality: { in: -90..90 }, allow_nil: true
  validates :longitude, numericality: { in: -180..180 }, allow_nil: true
  validate :not_a_member, if: :user
  validate :known_opportunities

  before_validation { self.email = user.email_address if user && email.blank? }
  before_save { self.status_changed_at = Time.current if status_changed? || new_record? }

  scope :waiting_for_account, -> { where(user_id: nil) }

  # The candidacies waiting for this person's address become theirs.
  def self.claim!(user)
    waiting_for_account.where(email: user.email_address.to_s.downcase).find_each do |candidacy|
      next if candidacy.organization.member?(user)
      candidacy.update!(user:)
    end
  end

  def display_name = user&.display_name || name.presence || email.split("@").first
  def located? = latitude.present? && longitude.present?
  def lng_lat = located? ? [ longitude, latitude ] : nil

  def opportunities = organization.internship_opportunities.where(id: opportunity_ids).ordered

  private
    def not_a_member
      errors.add(:base, :team_member) if organization&.member?(user)
    end

    def known_opportunities
      self.opportunity_ids = Array(opportunity_ids).map(&:to_i).uniq
      return if opportunity_ids.empty?
      known = organization.internship_opportunities.where(id: opportunity_ids).pluck(:id)
      errors.add(:opportunity_ids, :invalid) if (opportunity_ids - known).any?
    end
end

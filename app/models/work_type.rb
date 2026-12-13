# A team's own « type de travail » for noted hours (Q01 of the day with
# Eric), next to the eight every team shares (TimeEntry::WORK_TYPES). An
# admin of the team adds, renames and archives them; an archived type is
# no longer offered but stays on the hours that carry it, so it is never
# deleted (Michael, 2026-12-12).
class WorkType < ApplicationRecord
  NAME_MAX_LENGTH = 40
  MAX_PER_TEAM = 30

  belongs_to :organization
  has_many :time_entries, foreign_key: :team_work_type_id, inverse_of: :team_work_type, dependent: :nullify

  normalizes :name, with: ->(value) { value.to_s.squish }

  validates :name, presence: true, length: { maximum: NAME_MAX_LENGTH }
  validates :name, uniqueness: { scope: :organization_id, case_sensitive: false }
  validate :not_a_base_type
  validate :room_in_team, on: :create

  scope :active, -> { where(archived_at: nil) }
  scope :ordered, -> { order(:position, :id) }

  before_create { self.position = (organization.work_types.maximum(:position) || -1) + 1 }

  def archived? = archived_at.present?
  def key = "team:#{id}"

  def as_json(*)
    { id:, key:, name:, archived: archived?, hours: (time_entries.sum(:minutes) / 60.0).round(2) }
  end

  private
    # « Coordination » is already there for everyone: a team copy would
    # split the same hours in two.
    def not_a_base_type
      taken = TimeEntry::WORK_TYPES.flat_map { |key| I18n.available_locales.map { |locale| I18n.t("time_entries.work_types.#{key}", locale:).downcase } }
      errors.add(:name, :base_type) if name.present? && taken.include?(name.downcase)
    end

    def room_in_team
      errors.add(:base, :too_many, count: MAX_PER_TEAM) if organization && organization.work_types.count >= MAX_PER_TEAM
    end
end

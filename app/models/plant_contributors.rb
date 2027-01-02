# Who helped a species into the catalogue: the person who added it, the one
# who reviewed it and the ones whose correction was accepted. Shown to any
# signed-in person (Michael, 2026-12-30), by first name and picture only:
# never a family name, an e-mail address or a map. Someone who prefers to
# stay discreet (`users.credited_in_catalogue`), or who gave no name, is
# left out without a trace.
class PlantContributors
  attr_reader :species

  def initialize(species)
    @species = species
  end

  # The part of `users.name` shown, or nil: never the start of the e-mail
  # address `User#display_name` falls back to.
  def self.first_name(user)
    name = user&.name.to_s.split.first
    name unless name.blank? || name.include?("@")
  end

  def self.credit?(user) = user.present? && user.credited_in_catalogue? && first_name(user).present?

  # `fromSemisto`: nobody proposed it, it comes from Semisto's own lists.
  def as_json(*)
    {
      fromSemisto: species.proposed_by_id.nil?,
      addedBy: person_json(species.proposed_by, species.created_at),
      reviewedBy: (person_json(species.reviewed_by, species.reviewed_at) if species.reviewed?),
      correctedBy: corrections.map { |user, rows| person_json(user, rows.map(&:reviewed_at).compact.max).merge(fields: rows.map(&:field).uniq) }
    }
  end

  # For an AI (the MCP): the first names alone.
  def first_names
    json = as_json
    {
      added_by: json.dig(:addedBy, :firstName) || ("Semisto" if json[:fromSemisto]),
      reviewed_by: json.dig(:reviewedBy, :firstName),
      corrected_by: json[:correctedBy].map { _1[:firstName] }
    }.compact_blank
  end

  private
    def corrections
      rows = species.corrections.where(status: "accepted").includes(user: { avatar_attachment: :blob }).order(:reviewed_at, :id)
      rows.group_by(&:user).select { |user, _| self.class.credit?(user) }
    end

    def person_json(user, on)
      return nil unless self.class.credit?(user)
      # `person` only says, inside this sheet, that two entries are the same one.
      { person: people.index(user.id) || people.push(user.id).size - 1, firstName: self.class.first_name(user), avatarUrl: user.avatar_url, on: on&.to_date&.iso8601, **totals(user) }
    end

    def people = @people ||= []

    # What the catalogue owes them in all, among the reviewed species.
    def totals(user)
      @totals ||= {}
      @totals[user.id] ||= {
        added: PlantSpecies.reviewed.where(proposed_by_id: user.id).count,
        reviewed: PlantSpecies.reviewed.where(reviewed_by_id: user.id).count
      }
    end
end

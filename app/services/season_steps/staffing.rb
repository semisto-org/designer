module SeasonSteps
  # Who works on a season step, and for how many hours: read when the step's
  # dialog opens, with the room each member of the team has between its two
  # dates (Teams::Workload), so that the team decides there and then who
  # takes a project (Michael, 2026-12-24). For the members of the map's team
  # only, never its client.
  class Staffing
    # The phases of « Temps et dépenses » a step's hours are noted under.
    PHASES = { "design" => %w[pre_design design], "works" => %w[implementation] }.freeze

    def self.for?(map, user) = !!(Invoicing.for?(map, user) && map.organization&.member?(user))
    def self.phases_of(kind) = PHASES.fetch(Invoicing.group_of(kind))

    # Replaces the people of `step`: [{ user_id:, minutes: }]. Members of the
    # team only; someone who has left it since stays as planned.
    def self.assign!(step, people)
      members = step.map.organization.memberships.pluck(:user_id)
      wanted = people.to_h { [ _1[:user_id].to_i, _1[:minutes].to_i ] }
      step.people.where(user_id: members).where.not(user_id: wanted.keys).destroy_all
      wanted.each do |user_id, minutes|
        person = step.people.find_or_initialize_by(user_id:)
        person.errors.add(:user, :invalid) unless members.include?(user_id) || person.persisted?
        raise ActiveRecord::RecordInvalid, person if person.errors.any?
        person.update!(minutes:)
      end
      step.people.reset
    end

    def initialize(map, step: nil, today: Date.current)
      @map = map
      @step = step
      @today = today
    end

    def as_json(starts_on:, due_on:)
      planned = @step ? @step.people.to_h { [ _1.user_id, _1.minutes ] } : {}
      room = Teams::Workload.new(@map.organization, today: @today, except: @step).room(starts_on..due_on)
      {
        people: room.map { |user, free| { id: user.id, name: user.display_name, avatarUrl: user.avatar_url, minutes: planned[user.id], freeMinutes: free } },
        leftMinutes: Task::STEP_KINDS.index_with { left_minutes(_1) }
      }
    end

    private
      # What the accepted offer still has in hours for this kind of step: its
      # envelopes, less what is noted, or what the other steps plan when that
      # is more (their hours are noted as they go). nil without an offer.
      def left_minutes(kind)
        phases = envelopes.select { self.class.phases_of(kind).include?(_1[:key]) && _1[:envelopeHours] }
        return nil if phases.empty?
        envelope = phases.sum { _1[:envelopeHours] * 60 }.round
        noted = phases.sum { _1[:hours] * 60 }.round
        [ envelope - [ noted, planned_elsewhere(kind) ].max, 0 ].max
      end

      def envelopes = @envelopes ||= TimeEntry::Envelopes.new(@map, entries: @map.time_entries.to_a).phases

      def planned_elsewhere(kind)
        group = Invoicing.group_of(kind)
        @others ||= @map.tasks.steps.includes(:people).where.not(id: @step&.id).to_a
        @others.select { Invoicing.group_of(_1.step_kind) == group }.sum { |step| step.people.sum(&:minutes) }
      end
  end
end

module Teams
  # « La charge de chacun » in hours: what the season steps ask of each
  # member of the team over the coming six months, against the hours they
  # have in a week, and when they get free again (Michael, 2026-12-24).
  #
  # The hours left of a step are spread evenly over its working days still to
  # come. They are what was planned less what the person noted on the project
  # since the step began; someone who notes no hours is taken to advance with
  # the calendar. Steps still pencilled in (« prévisionnel ») are counted
  # apart, never added to the signed ones. Projects on hold or closed ask
  # nothing of anyone.
  class Workload
    MONTHS = 6
    # Under half of their hours taken, someone can take a project on.
    FREE_SHARE = 0.5
    # The steps that happen outside.
    ON_SITE = %w[site plant].freeze

    Share = Struct.new(:step, :planned, :left, :days, keyword_init: true) do
      def pencilled? = step.forecast
      def per_day = days.empty? ? 0 : left.to_f / days.size
    end

    def initialize(team, today: Date.current, except: nil)
      @team = team
      @today = today
      @except = except
    end

    def months = @months ||= (0...MONTHS).map { month_key(@today.beginning_of_month >> _1) }

    # One line per member, by name.
    def people = @people ||= memberships.map { person(_1) }

    # The minutes each member still has between two dates, signed steps taken
    # off: { user => minutes }, nil for someone whose weekly hours are unknown.
    def room(range)
      days = working_days([ range.begin, @today ].max..range.end)
      memberships.to_h do |membership|
        taken = by_day(shares_of(membership.user_id).reject(&:pencilled?))
        [ membership.user, membership.weekly_minutes && (days.sum { daily(membership) - taken[_1] }).round ]
      end
    end

    private
      def month_key(date) = date.strftime("%Y-%m")
      def daily(membership) = membership.weekly_minutes / 5.0

      def memberships
        @memberships ||= @team.memberships.includes(:user).sort_by { [ _1.user.display_name.downcase, _1.user_id ] }
      end

      def person(membership)
        shares = shares_of(membership.user_id)
        signed, pencilled = shares.partition { !_1.pencilled? }.map { by_day(_1) }
        weekly = membership.weekly_minutes
        {
          userId: membership.user_id, membershipId: membership.id, weeklyMinutes: weekly,
          months: months.map do |month|
            {
              month:, signedMinutes: in_month(signed, month), pencilledMinutes: in_month(pencilled, month),
              availableMinutes: weekly && (working_days(month_range(month)).size * daily(membership)).round
            }
          end,
          freeOn: weekly && free_on(membership, signed)&.iso8601,
          onSiteMinutes: shares.select { !_1.pencilled? && ON_SITE.include?(_1.step.step_kind) }.sum(&:left).round,
          steps: shares.map { share_json(_1) }
        }
      end

      def share_json(share)
        step = share.step
        {
          stepId: step.id, mapId: step.map_id, name: step.map.name, title: step.title, kind: step.step_kind,
          startsOn: step.starts_on.iso8601, endsOn: step.due_on.iso8601, pencilled: step.forecast,
          late: step.due_on < @today, plannedMinutes: share.planned, leftMinutes: share.left.round
        }
      end

      # The Monday after the last week the signed steps take half their hours
      # or more; today when there is none.
      def free_on(membership, signed)
        busy = signed.group_by { |day, _| day.beginning_of_week }.select do |week, taken|
          days = working_days([ week, @today ].max..week.end_of_week).size
          taken.sum(&:last) >= days * daily(membership) * FREE_SHARE
        end
        busy.empty? ? @today : busy.keys.max + 7
      end

      def month_range(month)
        first = Date.strptime(month, "%Y-%m")
        [ first, @today ].max..first.end_of_month
      end

      def in_month(by_day, month) = by_day.sum { |day, minutes| month_key(day) == month ? minutes : 0 }.round

      def by_day(shares)
        shares.each_with_object(Hash.new(0)) { |share, days| share.days.each { days[_1] += share.per_day } }
      end

      # Monday to Friday; a step held on a weekend keeps its own days.
      def working_days(range)
        days = range.to_a
        days.reject { _1.saturday? || _1.sunday? }
      end

      def step_days(range) = working_days(range).presence || range.to_a

      def shares_of(user_id) = shares.fetch(user_id, [])

      def shares
        @shares ||= planned.group_by(&:user_id).transform_values do |lines|
          lines.group_by { [ _1.task.map_id, SeasonSteps::Staffing.phases_of(_1.task.step_kind) ] }
               .flat_map { |(map_id, phases), list| project_shares(list, noted.fetch([ map_id, list.first.user_id ], []).select { phases.include?(_1.phase) }) }
               .sort_by { [ _1.step.due_on, _1.step.id ] }
        end
      end

      # The person's steps on one project, the first to end first: each takes
      # its part of the hours noted since it began, so none counts twice.
      def project_shares(lines, entries)
        pool = entries.map { [ _1.worked_on, _1.minutes ] }
        lines.sort_by { [ _1.task.due_on, _1.task_id ] }.filter_map do |line|
          step = line.task
          done = take(pool, step.starts_on, line.minutes)
          next if step.done? || step.id == @except&.id || (step.forecast && step.due_on < @today)
          Share.new(step:, planned: line.minutes, left: left(line, done), days: days_left(step))
        end
      end

      def take(pool, from, wanted)
        pool.sum do |entry|
          next 0 if entry[0] < from
          part = [ entry[1], wanted ].min
          entry[1] -= part
          wanted -= part
          part
        end
      end

      def left(line, done)
        return line.minutes - done if done.positive? || line.task.starts_on >= @today
        total = step_days(line.task.starts_on..line.task.due_on).size
        coming = line.task.due_on < @today ? 0 : step_days(@today..line.task.due_on).size
        line.minutes * [ coming.to_f / total, 1 ].min
      end

      # A late step is finished in the coming month.
      def days_left(step)
        last = step.due_on < @today ? @today + 27 : step.due_on
        step_days([ step.starts_on, @today ].max..last)
      end

      def planned
        @planned ||= SeasonStepPerson.joins(:task).where(tasks: { map_id: maps.map(&:id) }, user_id: memberships.map(&:user_id))
                                     .where.not(tasks: { step_kind: nil }).includes(task: :map).to_a
      end

      def maps
        @maps ||= @team.maps.active.where(own_place: false, closed_at: nil, on_hold_since: nil).to_a
      end

      # The hours noted on these projects, by project and person.
      def noted
        @noted ||= begin
          first = planned.map { _1.task.starts_on }.min
          entries = first ? TimeEntry.where(map_id: planned.map { _1.task.map_id }.uniq, worked_on: first..) : TimeEntry.none
          entries.select(:id, :map_id, :user_id, :phase, :worked_on, :minutes).group_by { [ _1.map_id, _1.user_id ] }
        end
      end
  end
end

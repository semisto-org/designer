module FieldDay
  # « Ce samedi »: the works of the plan in the order one does them, water
  # then access then structures then plants, each said possible this Saturday
  # or waiting for its month, its phase, or the digging next to it; what to
  # begin with; and the tasks people already have about those works.
  #
  # It reads Implementation::Plan and Task, and never says a price.
  class Board
    # Planting this near a trench still to dig is planting twice (m).
    DIGGING_REACH_M = 4
    # A way waits for the trench it crosses, not for the one it runs beside.
    CROSSED_M = 0.5
    DUG = Doubts::DUG
    DONE_TASKS_FOR = 14.days
    MOST_TASKS = 60
    MOST_FIRST = 3
    TASK_KEYS = %i[id title notes key dueOn completedAt completedBy assignee].freeze

    # One line of « Ta liste ». Every key is there, and `features` is always a
    # list: a line of one's own is about no element (Task#as_json leaves out
    # what is empty).
    def self.task_json(task)
      json = task.as_json
      TASK_KEYS.to_h { [ _1, json[_1] ] }.merge(features: json[:features] || [])
    end

    # plan: an Implementation::Plan already read, a supposed one for instance (Phasing).
    def initialize(map, today: Date.current, plan: nil)
      @map = map
      @today = today
      @plan = plan&.as_json
      @saturday = FieldDay.saturday(today)
    end

    def as_json(*)
      {
        saturday: @saturday.iso8601, season: season, seasonText: I18n.t("field_day.season.#{season}"),
        first: first, phases: phases, unphased: works_of(plan[:unassigned][:groups], nil),
        proposal: plan[:phases].empty? && plan[:unassigned][:groups].any?, drawnAsExisting: plan[:drawnAsExisting].size,
        tasks: tasks.map { self.class.task_json(_1) }
      }
    end

    def season
      case @saturday.month
      when 12, 1, 2 then "winter"
      when 3, 4 then "early_spring"
      when 5, 6 then "late_spring"
      when 7, 8 then "summer"
      when 9, 10 then "autumn"
      else "late_autumn"
      end
    end

    private
      # The networks stay in the editor: this page leaves with the person.
      def plan = @plan ||= Implementation::Plan.new(@map, networks: false).as_json

      def phases
        @phases ||= plan[:phases].map do |phase|
          { id: phase[:id], name: phase[:name], startsOn: phase[:startsOn], endsOn: phase[:endsOn], done: phase[:done], count: phase[:count],
            hours: phase[:hours][:total].round, works: works_of(phase[:groups], phase) }
        end
      end

      def works = phases.flat_map { _1[:works] } + works_of(plan[:unassigned][:groups], nil)

      def works_of(groups, phase)
        (@works_of ||= {})[phase&.fetch(:id)] ||= groups.sort_by.with_index { |g, i| [ Implementation::Plan::DESIGN_LAYERS.index(g[:layer]) || 9, i ] }.map do |group|
          todo = group[:featureIds] - done_ids
          {
            key: "#{phase&.fetch(:id) || 0}-#{group[:key]}", phaseId: phase&.fetch(:id), kind: group[:kind], layer: group[:layer],
            label: title(group), count: group[:count], done: group[:count] - todo.size, featureIds: group[:featureIds], todoIds: todo,
            hours: group[:hours], machine: group[:machine] || nil, stakeIds: todo & stakeable_ids, lines: lines_of(group, todo & stakeable_ids),
            digs: group[:digs], species: (group[:label] if group[:kind] == "plant"), **state(group, phase, todo)
          }.compact
        end.sort_by.with_index { |work, i| [ day_of(work), i ] }
      end

      # What can be done now, then month by month, what follows a trench after it; what is done last.
      def day_of(work)
        case work[:state]
        when "done" then Date.new(9999)
        when "wait" then work[:waits][:on] ? Date.iso8601(work[:waits][:on]) : opening(Implementation::WorkEstimate.months("dry"), @saturday)
        else @saturday
        end
      end

      # Several swales on one line of the list are staked one by one, each under its name.
      def lines_of(group, ids)
        return nil if ids.size < 2 || group[:kind] == "plant"
        names = FieldDay.names(@map.features.where(id: ids).to_a)
        ids.map { { id: _1, label: names[_1] } }
      end

      def title(group)
        kind = group[:label] || I18n.t("editor.kinds.#{group[:kind]}", default: group[:kind].humanize)
        return group[:names].first if group[:count] == 1 && group[:names].any?
        group[:count] > 1 ? "#{kind} × #{group[:count]}" : kind
      end

      # now | partly | wait | done, and for what one waits.
      def state(group, phase, todo)
        return { state: "done" } if todo.empty?

        months = Implementation::WorkEstimate.months(group[:season])
        starts = phase && Date.iso8601(phase[:startsOn])
        opens = opening(months, [ starts, @saturday ].compact.max)
        blocked = group[:layer] == "water" || group[:digs] ? [] : todo & beside_digging.keys
        if opens > @saturday
          reason = starts && starts > @saturday && months.include?(@saturday.month) ? "phase" : "season"
          ends = phase && Date.iso8601(phase[:endsOn])
          reason = "outside" if ends && ends >= @saturday && opens > ends # its month never comes within this phase
          return { state: "wait", waits: { reason:, season: group[:season], month: I18n.l(opens, format: "%B").downcase, on: opens.iso8601 } }
        end
        return { state: "now", season: group[:season] } if blocked.empty?

        digging = { reason: "digging", work: beside_digging[blocked.first], count: blocked.size }
        blocked.size == todo.size ? { state: "wait", waits: digging } : { state: "partly", season: group[:season], waits: digging, nowIds: todo - blocked }
      end

      # The first Saturday, from `from`, that falls in one of the months.
      def opening(months, from)
        return from if months.include?(from.month)
        (1..12).map { |i| (from.beginning_of_month >> i) }.find { months.include?(_1.month) } || from
      end

      # { id of an element to plant or build => name of the trench beside it still to dig }
      def beside_digging
        @beside_digging ||= begin
          sql = <<~SQL.squish
            SELECT DISTINCT ON (near.id) near.id, dug.id AS dug_id
            FROM map_features near JOIN map_features dug ON dug.map_id = near.map_id AND dug.id <> near.id
            WHERE near.map_id = :map AND dug.id IN (:dug) AND near.layer IN ('access', 'structures', 'plants', 'animals')
              AND ST_DWithin(near.geometry::geography, dug.geometry::geography, CASE near.layer WHEN 'access' THEN :crossed ELSE :reach END)
            ORDER BY near.id, ST_Distance(near.geometry::geography, dug.geometry::geography)
          SQL
          dug = plan_groups.select { dug?(_1) }.flat_map { _1[:featureIds] } - done_ids
          if dug.empty? then {}
          else
            names = MapFeature.labels_for(@map.features.where(id: dug).to_a)
            MapFeature.connection.select_rows(MapFeature.sanitize_sql([ sql, { map: @map.id, dug:, reach: DIGGING_REACH_M, crossed: CROSSED_M } ])).to_h { |id, by| [ id, names[by] ] }
          end
        end
      end

      # A trench by its kind, a buried tank or a floor to level by what the plan found.
      def dug?(work) = DUG.include?(work[:kind]) || work[:digs].present?

      def plan_groups = plan[:phases].flat_map { _1[:groups] } + plan[:unassigned][:groups]

      def features = @features ||= @map.features.where(id: plan_groups.flat_map { _1[:featureIds] }).select(:id, :layer, :kind, :status, :properties, :map_id).to_a

      def done_ids = @done_ids ||= features.reject(&:planned?).map(&:id)

      def stakeable_ids = @stakeable_ids ||= features.select { Staking::LAYERS.include?(_1.layer) && _1.status == "active" }.map(&:id)

      # What to begin with. The water first, even when the digging waits: its
      # stakes can stand now. Then what is in its season and will not wait
      # for the next one; then the first way or shelter that can be made.
      def first
        todo = works.reject { _1[:state] == "done" }
        open = todo.select { %w[now partly].include?(_1[:state]) }
        dig = todo.find { DUG.include?(_1[:kind]) && _1[:stakeIds].any? }
        in_season = open.find { _1 != dig && _1[:season] != "any" }
        other = open.find { ![ dig, in_season ].include?(_1) && %w[water access structures].include?(_1[:layer]) }
        [
          dig && step(dig[:state] == "now" ? "dig" : "stake", dig),
          in_season && step(in_season[:season] == "dry" ? "dig" : "plant", in_season),
          other && step("build", other)
        ].compact.first(MOST_FIRST)
      end

      # A line is staked one at a time; the plants of a row together, on several pages when they are many.
      def step(act, work)
        plants = work[:layer] == "plants" && work[:kind] == "plant"
        ids = (work[:nowIds] || work[:todoIds]).first(plants ? Staking::MOST_IN_ALL : 1)
        name = plants || work[:count] == 1 ? work[:label] : FieldDay.names(@map.features.where(id: ids).to_a)[ids.first]
        until_month = act == "plant" && I18n.l(closing(work[:season]), format: "%B").downcase
        { act:, key: work[:key], featureIds: ids, label: name, stakeable: (ids - stakeable_ids).empty?,
          why: I18n.t("field_day.first.#{act}", month: until_month || work.dig(:waits, :month) || I18n.t("field_day.first.its_day")) }
      end

      # The last month the season stays open, from this Saturday on.
      def closing(season)
        months = Implementation::WorkEstimate.months(season)
        (0..11).map { |i| @saturday.beginning_of_month >> i }.take_while { months.include?(_1.month) }.last || @saturday
      end

      def tasks
        recent = @map.tasks.where(completed_at: nil).or(@map.tasks.where(completed_at: DONE_TASKS_FOR.ago..))
        about = recent.where(id: TaskFeature.select(:task_id)).or(recent.where(task_list_id: @map.task_lists.where(key: TaskList::FIELD_KEY).select(:id)))
        about.where(step_kind: nil).includes(:assignee, :agent, :completed_by, :features)
          .order(Arel.sql("completed_at IS NOT NULL"), Arel.sql("due_on ASC NULLS LAST"), :id).limit(MOST_TASKS)
      end
  end
end

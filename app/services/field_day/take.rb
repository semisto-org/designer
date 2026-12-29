module FieldDay
  # « Je l'emporte »: the staking and the doubts chosen become tasks of the
  # map, in the list « À voir sur place », tied to their work: the phone
  # shows them the week they are due, like any other. Taken twice, the same
  # tasks are brought up to date. The element keeps which stakes and which
  # two fixed points the paper speaks of (Staking#to_property).
  class Take
    Result = Data.define(:tasks, :feature)

    def initialize(staking, by:, on: nil, doubts: [])
      @staking = staking
      @by = by
      @on = on || FieldDay.saturday
      @doubts = Array(doubts).map(&:to_s)
    end

    def run!
      Task.transaction do
        tasks = [ staking_task, *doubt_tasks ]
        Result.new(tasks:, feature: remember)
      end
    end

    # One doubt alone, asked from the page.
    def ask!(key)
      doubt = Doubts.new(staking).find(key) or raise Error, I18n.t("field_day.errors.no_doubt")
      known = doubt.task_id && staking.map.tasks.find_by(id: doubt.task_id)
      known || Task.transaction { put_doubt(doubt) }
    end

    private
      attr_reader :staking

      def list = @list ||= TaskList.field!(staking.map, by: @by)

      def staking_task
        title = staking.parts? ? I18n.t("field_day.task.stake_part", work: staking.label, from: staking.numbers.first, to: staking.numbers.last) : I18n.t("field_day.task.stake", work: staking.label, count: staking.stakes.size)
        # One task per page of a long line: the second does not write over the first.
        put(staking.part > 1 ? "#{Staking::KEY}_#{staking.part}" : Staking::KEY, title:, notes: staking.to_text, on: @on)
      end

      def doubt_tasks
        all = Doubts.new(staking)
        @doubts.filter_map do |key|
          doubt = all.find(key)
          # The rain check is already on the map: never asked twice.
          next if doubt.nil? || (doubt.task_id && key == "water_path")
          put_doubt(doubt)
        end
      end

      def put_doubt(doubt)
        put(Doubts.task_key(doubt.key), title: I18n.t("field_day.task.doubt", title: doubt.title, work: staking.label), notes: "#{doubt.body}\n#{doubt.moment}", on: doubt.on)
      end

      # One open task per work and key.
      def put(key, title:, notes:, on:)
        task = staking.map.tasks.pending.where(key:).about(staking.features.map(&:id)).first ||
          list.tasks.new(map: staking.map, key:, created_by: @by, features: staking.features)
        task.update!(title: title.truncate(Task::TITLE_MAX_LENGTH), notes: notes.truncate(Task::NOTES_MAX_LENGTH), due_on: on)
        task
      end

      def remember
        return nil if staking.features.many? || staking.shape == "points"
        feature = staking.feature
        feature.update!(properties: feature.properties.merge(Staking::KEY => staking.to_property), updated_by: @by)
        feature
      end
  end
end

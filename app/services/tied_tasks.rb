# The tasks Terranova itself writes about one element (« After the next heavy
# rain, go and see »: Earthworks::RainCheck; the visit of the week:
# FieldDay::FirstVisit) live and go with that element. Taken back with it when
# nobody touched them, there again with it, the same.
class TiedTasks
  KEYS = [ Earthworks::RainCheck::TASK_KEY, FieldDay::FirstVisit::KEY ].freeze
  # The lists made for them: gone too when nothing else is on them.
  LISTS = [ Earthworks::RainCheck::LIST_KEY, TaskList::FIELD_KEY ].freeze

  class << self
    # The element leaves the map (« Annuler », the bin). A task that a person
    # ticked, renamed, gave, dated, moved or tied to something else is theirs,
    # and stays. What goes is kept aside, a week, for bring_back!.
    def withdraw!(feature, by:)
      tasks = of(feature).select { |task| untouched?(task) && task.task_features.pluck(:map_feature_id) == [ feature.id ] }
      return if tasks.empty?

      kept = tasks.map do |task|
        list = task.task_list
        alone = LISTS.include?(list.key) && untouched?(list) && list.tasks.where.not(id: task.id).none?
        { task: row(task), list: (row(list) if alone) }.tap { alone ? list.reload.destroy! : task.destroy! }
      end
      IdempotentRequest.where(key: memory(feature)).delete_all
      IdempotentRequest.create!(user: by, key: memory(feature), status: 200, body: kept.to_json)
    end

    # The element is back (« Rétablir »): the tasks that went with it are
    # there again. One that a person had deleted does not come back.
    def bring_back!(feature)
      kept = IdempotentRequest.find_by(key: memory(feature)) or return
      kept.destroy!
      JSON.parse(kept.body).each do |was|
        next if wanted_no_more?(feature, was["task"]["key"])

        list = list_for(feature.map, was)
        again(list.tasks, was["task"].merge("map_id" => feature.map_id, "task_list_id" => list.id), features: [ feature ])
      end
    end

    # Many elements at once, an idea thrown away: only those a task speaks of.
    def withdraw_all!(features, by:)
      told = Task.where(key: KEYS).about(features.map(&:id)).joins(:task_features).distinct.pluck("task_features.map_feature_id")
      features.each { |feature| withdraw!(feature, by:) if told.include?(feature.id) }
    end

    def bring_all_back!(features)
      kept = IdempotentRequest.where(key: features.map { memory(_1) }).pluck(:key)
      features.each { |feature| bring_back!(feature) if kept.include?(memory(feature)) }
    end

    private
      def of(feature) = Task.where(map_id: feature.map_id, key: KEYS).about([ feature.id ]).order(:id).to_a

      # Another took its place meanwhile, or the element needs none any more.
      def wanted_no_more?(feature, key)
        case key
        when Earthworks::RainCheck::TASK_KEY then !Earthworks::RainCheck.applies_to?(feature) || Earthworks::RainCheck.for_feature(feature)
        when FieldDay::FirstVisit::KEY then FieldDay::FirstVisit.of(feature.map)
        end
      end

      # The one it was on, the one of the same kind, or a new one like it.
      def list_for(map, was)
        made = was["list"]
        map.task_lists.find_by(id: was["task"]["task_list_id"]) || (made && map.task_lists.find_by(key: made["key"])) ||
          (made && again(map.task_lists, made)) || Earthworks::RainCheck.list!(map, by: nil)
      end

      # Any change of a task or of a list leaves its date on it.
      def untouched?(record) = record.updated_at == record.created_at

      # Led by a space: a key sent by a client is stripped (IdempotentRequests),
      # so none can take this one's place.
      def memory(feature) = " tied_tasks:#{feature.id}"

      # To the microsecond, which JSON does not keep by itself.
      def row(record) = record.attributes.transform_values { _1.acts_like?(:time) ? _1.iso8601(6) : _1 }

      # The row as it was, its number, its dates and its place included.
      def again(scope, attributes, **more)
        attributes = attributes.merge("created_by_id" => User.where(id: attributes["created_by_id"]).pick(:id))
        record = scope.create!(attributes.merge(more))
        record.update_columns(position: attributes["position"]) if attributes["position"]
        record
      end
  end
end

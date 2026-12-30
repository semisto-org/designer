module Earthworks
  # A work that moves water or soil (a swale, a pond, a mound…) is a guess
  # until the land has answered: the relief model is a metre-grid and a few
  # centimetres decide where a downpour goes. Each new one gets a task on its
  # map, « after the next heavy rain, go and see where the water really
  # runs », tied to the work, whoever traced it (in 3D, on the map, on the
  # phone, or an AI draft accepted). The answer is a relief « Pendant
  # l'averse » noted on the land (storm_observation), read by the MCP's
  # get_storm_observations. It lives and goes with its work: taken back with
  # it when nobody touched it, there again with it (withdraw!, bring_back!).
  class RainCheck
    KINDS = %w[swale keyline ditch pond basin wetland dry_pond soakaway diversion mound check_dam beaver_dam_analogue fascine hedge_bank half_moon].freeze
    TASK_KEY = "rain_check".freeze
    LIST_KEY = "rain_checks".freeze

    def self.applies_to?(feature)
      KINDS.include?(feature.kind) && feature.status == "active" && feature.layer != "existing"
    end

    # The task (added once per work), or nil when the work needs none.
    def self.add!(feature, by:)
      return nil unless applies_to?(feature)

      existing = for_feature(feature)
      return existing if existing

      map = feature.map
      list = map.task_lists.find_by(key: LIST_KEY) ||
        map.task_lists.create!(key: LIST_KEY, name: I18n.t("earthworks.rain_check.list"), created_by: by)
      list.tasks.create!(
        map:, key: TASK_KEY, created_by: by, features: [ feature ],
        title: I18n.t("earthworks.rain_check.title", work: work_name(feature)).truncate(Task::TITLE_MAX_LENGTH),
        notes: I18n.t("earthworks.rain_check.notes.#{feature.kind}", default: I18n.t("earthworks.rain_check.notes.default"))
      )
    end

    # Adds the tasks of several works (drafts accepted at once); returns them.
    def self.add_all!(features, by:) = features.filter_map { add!(_1, by:) }

    # The work leaves the map (« Annuler », the bin): its task goes with it,
    # and the list made for it when nothing else is on it. A task that a
    # person ticked, renamed, gave, dated, moved or tied to something else is
    # theirs, and stays. What goes is kept aside, a week, for bring_back!.
    def self.withdraw!(feature, by:)
      task = for_feature(feature)
      return unless task && untouched?(task) && task.task_features.pluck(:map_feature_id) == [ feature.id ]

      list = task.task_list
      alone = list.key == LIST_KEY && untouched?(list) && list.tasks.where.not(id: task.id).none?
      IdempotentRequest.where(key: memory(feature)).delete_all
      IdempotentRequest.create!(user: by, key: memory(feature), status: 200, body: { task: row(task), list: (row(list) if alone) }.to_json)
      alone ? list.reload.destroy! : task.destroy!
    end

    # The work is back (« Rétablir »): the task that went with it is there
    # again, the same. One that a person had deleted does not come back.
    def self.bring_back!(feature)
      kept = IdempotentRequest.find_by(key: memory(feature)) or return
      kept.destroy!
      return if !applies_to?(feature) || for_feature(feature)

      was = JSON.parse(kept.body)
      lists = feature.map.task_lists
      list = lists.find_by(id: was["task"]["task_list_id"]) || lists.find_by(key: LIST_KEY) || again(lists, was["list"] || { "key" => LIST_KEY, "name" => I18n.t("earthworks.rain_check.list") })
      again(list.tasks, was["task"].merge("map_id" => feature.map_id, "task_list_id" => list.id), features: [ feature ])
    end

    def self.for_feature(feature)
      Task.where(map_id: feature.map_id, key: TASK_KEY).about([ feature.id ]).order(:id).first
    end

    # What the MCP and the 3D view say of a work's check: the task and
    # whether it is done, and the downpours noted since the work was traced.
    def self.summary(feature)
      task = for_feature(feature)
      return nil unless task || applies_to?(feature)

      observations = feature.map.features.active.where(kind: "storm_observation").where(created_at: feature.created_at..)
      { task_id: task&.id, title: task&.title, done: task&.done? || false, storm_observations_since: observations.count }
    end

    def self.work_name(feature)
      kind = I18n.t("editor.kinds.#{feature.kind}", default: feature.kind.humanize)
      feature.name.present? ? "#{kind} « #{feature.name} »" : kind
    end

    # Any change of a task or of a list leaves its date on it.
    def self.untouched?(record) = record.updated_at == record.created_at

    def self.memory(feature) = "rain_check:#{feature.id}"

    # To the microsecond, which JSON does not keep by itself.
    def self.row(record) = record.attributes.transform_values { _1.acts_like?(:time) ? _1.iso8601(6) : _1 }

    # The row as it was, its number, its dates and its place included.
    def self.again(scope, attributes, **more)
      attributes = attributes.merge("created_by_id" => User.where(id: attributes["created_by_id"]).pick(:id))
      record = scope.create!(attributes.merge(more))
      record.update_columns(position: attributes["position"]) if attributes["position"]
      record
    end
    private_class_method :untouched?, :memory, :row, :again
  end
end

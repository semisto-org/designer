module Ideas
  # « Avant de choisir, va voir » (relief/ideas): what two ideas side by side
  # ask to go and look at on the land, kept with the things to go and see.
  # Noted once per map and question: asked again from another tab, after a
  # reload or in the other language, it is the same task (its `key`, never
  # its words). One that a person deleted can be noted again.
  class Outside
    KEY = "ideas:outside:".freeze
    # Where the water goes, where a tree would stand in the way, or the shade on one place (« shade:zone:potager »).
    QUESTION = /\A(?:water|stakes|shade:[^\r\n]{1,300})\z/

    class Unreadable < StandardError; end

    Noted = Data.define(:task, :created) do
      def as_json(*) = { taskId: task.id, done: task.done? }
    end

    # { question => its task, whoever wrote it, done or not }
    def self.of(map)
      map.tasks.where("key LIKE ?", "#{Task.sanitize_sql_like(KEY)}%").order(id: :desc).to_h { |task| [ task.key.delete_prefix(KEY), Noted.new(task:, created: false) ] }
    end

    # Raises ActiveRecord::RecordInvalid.
    def self.note!(map, by:, question:, title:, notes: nil, feature_ids: [])
      raise Unreadable unless QUESTION.match?(question)

      map.with_lock do
        of(map)[question] || begin
          features = map.features.active.where(id: feature_ids).to_a
          task = TaskList.field!(map, by:).tasks.create!(map:, key: KEY + question, created_by: by, features:, title: title.to_s.truncate(Task::TITLE_MAX_LENGTH), notes:)
          Noted.new(task:, created: true)
        end
      end
    end
  end
end

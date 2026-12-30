module FieldDay
  # The one thing to go and see that closes the first hour on a land in 3D
  # (relief/start): a note on the spot and a task for Saturday, tied together.
  # Noted once per map: asked again from another tab, after a reload or in the
  # other language, it is the same one. « Annuler » takes both back (TiedTasks).
  class FirstVisit
    KEY = "first_visit".freeze
    # On the note: which one it is, whatever it is called since.
    MARK = "first_visit".freeze

    Noted = Data.define(:task, :note, :created) do
      def as_json(*) = { taskId: task.id, noteId: note&.id, dueOn: task.due_on&.iso8601, done: task.done? }
    end

    # Its task, whoever wrote it, done or not; nil when none was noted, or when it was taken back.
    def self.of(map) = map.tasks.where(key: KEY).order(:id).first

    def self.noted(map) = of(map)&.then { |task| Noted.new(task:, note: note_of(map), created: false) }

    # Raises ActiveRecord::RecordInvalid. `on` nil: this Saturday.
    def self.note!(map, by:, lng:, lat:, name:, title:, notes: nil, on: nil)
      map.with_lock do
        noted(map) || begin
          note = note_of(map) || map.features.create!(
            layer: "notes", kind: "note_point", name:, notes:, properties: { MARK => true },
            geometry: { "type" => "Point", "coordinates" => [ lng, lat ] }, created_by: by, updated_by: by
          )
          task = TaskList.field!(map, by:).tasks.create!(
            map:, key: KEY, created_by: by, features: [ note ], title: title.to_s.truncate(Task::TITLE_MAX_LENGTH), notes:, due_on: on || FieldDay.saturday
          )
          Noted.new(task:, note:, created: true)
        end
      end
    end

    def self.note_of(map) = map.features.active.where(kind: "note_point").where("properties @> ?", { MARK => true }.to_json).order(:id).first
    private_class_method :note_of
  end
end

# « En faire une tâche » on the deliverable's garden calendar (Eric,
# December 2026: tick « abricot » and get a work and maintenance notebook
# for the client or their gardener). The line becomes a task of the map's
# « Carnet d'entretien » list, due on the first day of the month it names
# (this month: today; a month gone by: next year), given to the person who
# asked so they can tick it off themselves.
class Deliverable::MaintenanceTask
  TAG = "carnet"

  def self.create!(map, user:, title:, month:, notes: nil, today: Date.current)
    list = TaskList.maintenance!(map, by: user)
    list.tasks.create!(
      map:, created_by: user, assignee: user,
      title: title.to_s.squish.truncate(Task::TITLE_MAX_LENGTH),
      notes: notes.to_s.strip.truncate(Task::NOTES_MAX_LENGTH).presence,
      due_on: due_on(month, today:), tags: [ TAG ]
    )
  end

  def self.due_on(month, today: Date.current)
    return today if month == today.month
    first = Date.new(today.year, month, 1)
    first < today ? first.next_year : first
  end
end

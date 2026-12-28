# The season steps of a project (design, work site, planting): tasks of its
# map with a start as well as a due date, kept in the map's season list
# (TaskList.season!). One source for every frieze that draws them: the
# map's « Tâches » page (this project alone) and the team board (every
# project of the team). A step may be a forecast (« prévisionnel »: an
# offer not signed yet), confirmed later with `forecast: false`.
module SeasonSteps
  # Bare-root planting: 1 November to the end of February.
  PLANTING_OPENS = [ 11, 1 ].freeze
  PLANTING_CLOSES = [ 2, -1 ].freeze
  PERMITTED = %i[title step_kind starts_on due_on forecast].freeze

  # What only the project's team reads and sets (Invoicing).
  TEAM_ONLY = %i[invoice_cents].freeze

  module_function

  # What `user` may set on the steps of `map`.
  def permitted(map, user) = Invoicing.for?(map, user) ? PERMITTED + TEAM_ONLY : PERMITTED

  # This season's or the coming season's planting window.
  def window(today = Date.current)
    closes_this_year = Date.new(today.year, *PLANTING_CLOSES)
    if today <= closes_this_year
      Date.new(today.year - 1, *PLANTING_OPENS)..closes_this_year
    else
      Date.new(today.year, *PLANTING_OPENS)..Date.new(today.year + 1, *PLANTING_CLOSES)
    end
  end

  def window_json(today = Date.current)
    season = window(today)
    in_season = season.cover?(today)
    {
      opensOn: season.begin.iso8601, closesOn: season.end.iso8601, inSeason: in_season,
      weeks: ((in_season ? season.end - today : season.begin - today).to_i / 7.0).ceil
    }
  end

  # The steps of `maps` still to come or under way from the start of this
  # month, however far ahead they go (a project planned over several years:
  # the frieze scrolls to the last one).
  def coming(maps, today = Date.current)
    Task.steps.where(map_id: maps).where(due_on: today.beginning_of_month..).order(:starts_on, :id)
  end

  def json(task)
    { id: task.id, mapId: task.map_id, kind: task.step_kind, title: task.title,
      startsOn: task.starts_on.iso8601, dueOn: task.due_on.iso8601, done: task.done?, forecast: task.forecast }
  end

  # Saves a step with the people working on it, from a page's `params`
  # (step: { …, people: [{ user_id:, minutes: }] }); people stay as they are
  # when none are sent, or for someone outside the map's team.
  def save!(map, params, by:, step: nil)
    step_params = params.require(:step)
    attrs = step_params.permit(*permitted(map, by))
    people = step_params.permit(people: %i[user_id minutes])[:people] if step_params.key?(:people) && Staffing.for?(map, by)
    Task.transaction do
      step ? step.update!(attrs) : step = create!(map, attrs, by:)
      Staffing.assign!(step, people) if people
    end
    step
  end

  # Adds a step to `map`, in its season list; an empty name takes the kind's.
  def create!(map, attrs, by:)
    attrs = attrs.to_h.symbolize_keys.slice(*PERMITTED, *TEAM_ONLY)
    kind = attrs[:step_kind].to_s
    title = attrs[:title].presence || I18n.t("team_board.steps.#{kind}", default: kind)
    TaskList.season!(map, by:).tasks.create!(attrs.merge(map:, created_by: by, title:))
  end
end

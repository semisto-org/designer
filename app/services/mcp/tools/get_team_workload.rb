module Mcp
  module Tools
    # « La charge de chacun » in hours (Teams::Workload): what the season
    # steps ask of each member of a team over the coming six months, against
    # the hours they have, and when they get free, to decide with the team who
    # takes a project. For the team's members only.
    class GetTeamWorkload < Base
      arguments(properties: { team_id: { type: "integer", minimum: 1, description: :workload_team_id } }, required: %w[team_id])
      hints

      def perform(team_id:)
        team = Organization.find_by(id: team_id)
        raise ToolError, t("errors.team_not_found", id: team_id) unless team&.member?(user)
        raise ToolError, t("errors.overview_plan") unless team.maps.active.any? { TimeEntry.enabled_for?(_1) }
        { team: { id: team.id, name: team.name }, people: Teams::Workload.new(team).people.map { person_json(_1) }, url: "#{origin}/teams/#{team.id}/board" }
      end

      private
        def person_json(person)
          {
            user_id: person[:userId], name: names[person[:userId]], weekly_hours: hours(person[:weeklyMinutes]), free_on: person[:freeOn],
            on_site_hours: hours(person[:onSiteMinutes]),
            months: person[:months].map do |month|
              { month: month[:month], signed_hours: hours(month[:signedMinutes]), pencilled_hours: hours(month[:pencilledMinutes]),
                available_hours: hours(month[:availableMinutes]) }.compact
            end,
            steps: person[:steps].map do |step|
              { task_id: step[:stepId], map_id: step[:mapId], project: step[:name], title: step[:title], kind: step[:kind],
                starts_on: step[:startsOn], ends_on: step[:endsOn], pencilled: step[:pencilled], late: step[:late] || nil,
                planned_hours: hours(step[:plannedMinutes]), left_hours: hours(step[:leftMinutes]) }.compact
            end
          }.compact
        end

        def names = @names ||= Hash.new { |known, id| known[id] = User.find(id).display_name }
        def hours(minutes) = minutes && (minutes / 60.0).round(1)

        def summarize_result(data) = { people: data[:people].size }
    end
  end
end

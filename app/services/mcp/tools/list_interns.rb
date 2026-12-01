module Mcp
  module Tools
    # « Stagiaires » of one of the connected person's teams (Team plan): the
    # people who would like to join as interns, their town and how far it is
    # from the team's places, when they can come on site, their state, the
    # projects they were welcomed on; the opportunities and the public page.
    # Read only: contacting, welcoming and moving people along happen on the
    # team's page (url). E-mail addresses never leave through the MCP.
    class ListInterns < Base
      arguments(properties: { team_id: { type: "integer", minimum: 1, description: :interns_team_id } }, required: %w[team_id])
      hints

      def perform(team_id:)
        team = Organization.find_by(id: team_id)
        raise ToolError, t("errors.team_not_found", id: team_id) unless team&.membership_for(user)
        payload = Teams::InternsPayload.new(team, user)
        opportunities = team.internship_opportunities.ordered.includes(:map)
        {
          team: { id: team.id, name: team.name },
          page: { live: team.internships_live?, open: team.internships_open?, team_plan: team.internships_allowed?,
                  intro: team.internships_intro, public_url: "#{origin}/internships/#{team.slug}" },
          opportunities: opportunities.map { |o| { id: o.id, title: o.title, period: o.period, description: o.description, visible: o.active, map_id: o.map_id, map_name: o.map&.name } },
          interns: payload.candidacies.map do |c|
            nearest = payload.nearest(c)
            {
              id: c.id, name: c.display_name, status: c.status, since: c.created_at.to_date.iso8601, status_changed_at: c.status_changed_at&.iso8601,
              has_account: c.user_id.present?, city: c.city, availability: c.availability, presentation: c.presentation,
              opportunity_ids: c.opportunity_ids, team_note: c.team_note,
              nearest_place: nearest && { map_id: nearest[:mapId], map_name: nearest[:mapName], km: nearest[:km] },
              projects: c.placements.map { |p| { map_id: p.map_id, map_name: p.map.name } }
            }
          end,
          url: "#{origin}/teams/#{team.id}/interns"
        }
      end

      private
        def summarize_result(data) = { interns: data[:interns].size }
    end
  end
end
